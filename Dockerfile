FROM node:22-bookworm

WORKDIR /app

# Install dependencies first for better layer caching
COPY package.json package-lock.json ./
RUN npm ci

# Install Playwright Chromium & system dependencies
RUN npx playwright install chromium --with-deps

# Copy application source
COPY . .

# Build Next.js production bundle
RUN npm run build

# Hugging Face Spaces runs as non-root user and expects port 7860
RUN mkdir -p /app/data && chmod -R 777 /app/data

ENV NODE_ENV=production
ENV PORT=7860
EXPOSE 7860

CMD ["npx", "next", "start", "-p", "7860", "-H", "0.0.0.0"]
