# The build tools need Node.js 22.13 or newer
FROM node:24-alpine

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
