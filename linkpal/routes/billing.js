const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

router.get('/', requireAuth, (req, res) => {
  const user = res.locals.user;
  res.render('billing', {
    title: 'Billing & Plans',
    flash: req.query.msg || null,
    stripeKey: process.env.STRIPE_PUBLISHABLE_KEY || null
  });
});

router.post('/checkout', requireAuth, async (req, res) => {
  const user = res.locals.user;

  if (!process.env.STRIPE_SECRET_KEY) {
    return res.redirect('/billing?msg=stripe-not-configured');
  }

  try {
    const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);

    let customerId = user.stripe_customer_id;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        metadata: { userId: user.id }
      });
      customerId = customer.id;
    }

    let priceId = process.env.STRIPE_PRO_PRICE_ID;

    if (!priceId) {
      const product = await stripe.products.create({
        name: 'LinkPal Pro',
        description: 'Unlimited pages, links, themes, and analytics'
      });
      const price = await stripe.prices.create({
        product: product.id,
        unit_amount: parseInt(process.env.PRO_PRICE_CENTS) || 500,
        currency: 'usd',
        recurring: { interval: 'month' }
      });
      priceId = price.id;
    }

    const baseUrl = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;

    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      payment_method_types: ['card'],
      line_items: [{ price: priceId, quantity: 1 }],
      mode: 'subscription',
      success_url: `${baseUrl}/billing/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/billing?msg=cancelled`,
      metadata: { userId: user.id }
    });

    res.redirect(session.url);
  } catch (err) {
    console.error('Stripe checkout error:', err);
    res.redirect('/billing?msg=error');
  }
});

router.get('/success', requireAuth, async (req, res) => {
  const user = res.locals.user;
  const sessionId = req.query.session_id;

  if (!sessionId || !process.env.STRIPE_SECRET_KEY) {
    return res.redirect('/billing');
  }

  try {
    const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
    const session = await stripe.checkout.sessions.retrieve(sessionId);

    if (session.payment_status === 'paid') {
      db.users.updatePlan(user.id, 'pro', session.customer, session.subscription);
      return res.redirect('/dashboard?msg=upgraded');
    }
  } catch (err) {
    console.error('Stripe success verification error:', err);
  }

  res.redirect('/billing?msg=verification-pending');
});

router.post('/cancel', requireAuth, async (req, res) => {
  const user = res.locals.user;

  if (!user.stripe_subscription_id || !process.env.STRIPE_SECRET_KEY) {
    return res.redirect('/billing');
  }

  try {
    const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
    await stripe.subscriptions.update(user.stripe_subscription_id, {
      cancel_at_period_end: true
    });
    res.redirect('/billing?msg=cancel-scheduled');
  } catch (err) {
    console.error('Stripe cancel error:', err);
    res.redirect('/billing?msg=error');
  }
});

// Stripe webhook
router.post('/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  if (!process.env.STRIPE_SECRET_KEY || !process.env.STRIPE_WEBHOOK_SECRET) {
    return res.status(400).send('Webhooks not configured');
  }

  const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
  const sig = req.headers['stripe-signature'];

  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error('Webhook signature verification failed:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  switch (event.type) {
    case 'customer.subscription.deleted': {
      const subscription = event.data.object;
      const dbInstance = require('../db');
      const allUsers = dbInstance.users.getAll();
      const matchedUser = allUsers.find(u => {
        const full = dbInstance.users.findById(u.id);
        return full && full.stripe_subscription_id === subscription.id;
      });
      if (matchedUser) {
        dbInstance.users.updatePlan(matchedUser.id, 'free', matchedUser.stripe_customer_id, null);
      }
      break;
    }
    case 'invoice.payment_failed': {
      console.log('Payment failed for subscription:', event.data.object.subscription);
      break;
    }
  }

  res.json({ received: true });
});

module.exports = router;
