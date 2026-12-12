FROM node:24-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY db ./db
COPY tests ./tests
ENV NODE_ENV=production
EXPOSE 4000
USER node
CMD ["npm", "start"]
