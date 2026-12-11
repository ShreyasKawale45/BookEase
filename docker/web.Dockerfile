# Build context: ./web, plus the named context "docker" (./docker) for nginx.conf:
#   docker build -f docker/web.Dockerfile --build-context docker=docker web
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npx ng build --configuration production

FROM nginx:1.27-alpine
COPY --from=build /app/dist/web/browser /usr/share/nginx/html
COPY --from=docker nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
