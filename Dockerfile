FROM node:20-alpine
WORKDIR /app
COPY package.json ./
COPY backend/ ./backend/
COPY database/ ./database/
COPY public/ ./public/
RUN mkdir -p /app/data/uploads
ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000
CMD ["node", "backend/server.js"]
