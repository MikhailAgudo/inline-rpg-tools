FROM node:20-alpine

WORKDIR /app

# Required for esbuild binary compatibility on Alpine Linux
RUN apk add --no-cache libc6-compat

# Copy package manifests and install dependencies
COPY package.json package-lock.json ./
RUN npm ci

# Copy the rest of the source code
COPY . .

# Default command builds the plugin files into /app/dist
CMD ["npm", "run", "build"]
