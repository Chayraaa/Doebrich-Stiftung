FROM node:24-alpine AS development
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY vite.config.js index.html ./
COPY src ./src
COPY scripts ./scripts
COPY public/stiftung ./public/stiftung
COPY public/*.svg public/*.png ./public/
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "80", "--strictPort"]

FROM development AS build
COPY public ./public
RUN npm run build

FROM nginx:alpine AS production
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
