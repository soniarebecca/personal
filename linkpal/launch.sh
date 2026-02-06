#!/usr/bin/env bash
set -e

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
PURPLE='\033[0;35m'
NC='\033[0m'

echo ""
echo -e "${PURPLE}╔══════════════════════════════════════════════╗${NC}"
echo -e "${PURPLE}║                                              ║${NC}"
echo -e "${PURPLE}║   ${NC}LinkPal - Link-in-Bio SaaS${PURPLE}                 ║${NC}"
echo -e "${PURPLE}║   ${NC}One-Click Setup & Launch${PURPLE}                   ║${NC}"
echo -e "${PURPLE}║                                              ║${NC}"
echo -e "${PURPLE}╚══════════════════════════════════════════════╝${NC}"
echo ""

cd "$(dirname "$0")"

# Check Node.js
if ! command -v node &> /dev/null; then
    echo -e "${RED}Error: Node.js is not installed.${NC}"
    echo ""
    echo "Please install Node.js first:"
    echo "  - Visit https://nodejs.org and download the LTS version"
    echo "  - Or use: curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash - && sudo apt-get install -y nodejs"
    echo ""
    exit 1
fi

NODE_VERSION=$(node -v | sed 's/v//' | cut -d. -f1)
if [ "$NODE_VERSION" -lt 16 ]; then
    echo -e "${RED}Error: Node.js v16+ is required. You have $(node -v).${NC}"
    echo "Please update Node.js: https://nodejs.org"
    exit 1
fi

echo -e "${GREEN}[OK]${NC} Node.js $(node -v) detected"

# Create .env if it doesn't exist
if [ ! -f .env ]; then
    echo -e "${YELLOW}[SETUP]${NC} Creating .env configuration file..."
    SESSION_SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
    cat > .env << EOF
# LinkPal Configuration
PORT=3000
BASE_URL=http://localhost:3000
SESSION_SECRET=${SESSION_SECRET}

# Stripe (Optional - add later for payments)
# Get keys at https://dashboard.stripe.com/apikeys
STRIPE_SECRET_KEY=
STRIPE_PUBLISHABLE_KEY=
STRIPE_WEBHOOK_SECRET=
STRIPE_PRO_PRICE_ID=
PRO_PRICE_CENTS=500

# First registered user becomes admin automatically
ADMIN_EMAIL=
EOF
    echo -e "${GREEN}[OK]${NC} .env file created with secure session secret"
else
    echo -e "${GREEN}[OK]${NC} .env file exists"
fi

# Install dependencies
if [ ! -d "node_modules" ]; then
    echo -e "${YELLOW}[SETUP]${NC} Installing dependencies (first time only)..."
    npm install --production 2>&1 | tail -1
    echo -e "${GREEN}[OK]${NC} Dependencies installed"
else
    echo -e "${GREEN}[OK]${NC} Dependencies already installed"
fi

# Create data directory
mkdir -p data

echo ""
echo -e "${GREEN}═══════════════════════════════════════════════${NC}"
echo -e "${GREEN}  Setup complete! Starting LinkPal...${NC}"
echo -e "${GREEN}═══════════════════════════════════════════════${NC}"
echo ""
echo -e "  ${BLUE}What to do next:${NC}"
echo ""
echo -e "  1. Open ${PURPLE}http://localhost:3000${NC} in your browser"
echo -e "  2. Register your admin account (first user = admin)"
echo -e "  3. Start adding links to your bio page"
echo ""
echo -e "  ${BLUE}To enable payments (optional):${NC}"
echo ""
echo -e "  1. Create a Stripe account at ${PURPLE}https://stripe.com${NC}"
echo -e "  2. Get your API keys from the Stripe dashboard"
echo -e "  3. Add them to the ${YELLOW}.env${NC} file"
echo -e "  4. Restart LinkPal"
echo ""
echo -e "  ${BLUE}To deploy publicly:${NC}"
echo ""
echo -e "  - Railway:  ${PURPLE}https://railway.app${NC} (connect GitHub repo)"
echo -e "  - Render:   ${PURPLE}https://render.com${NC} (free tier available)"
echo -e "  - Fly.io:   ${PURPLE}https://fly.io${NC}    (free tier available)"
echo ""
echo -e "  Press ${YELLOW}Ctrl+C${NC} to stop the server."
echo ""

# Start the server
node server.js
