FROM node:22-alpine

WORKDIR /app

# Install dependencies first so Docker can cache this layer.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .

EXPOSE 3000

# Apply database migrations, then start the API. Render sets PORT.
CMD ["sh", "-c", "npm run migrate && npm start"]
