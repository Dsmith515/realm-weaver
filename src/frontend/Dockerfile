# Realm Weaver web app: the Vite build served by nginx, which also proxies /api to the API container.
# Build from src/frontend:  docker build src/frontend
# The build stage runs on the build machine's platform: its output (HTML, JS, CSS) is the same for every
# architecture, so only the nginx stage below differs between the amd64 and arm64 images.

FROM --platform=$BUILDPLATFORM node:24-alpine AS build
WORKDIR /web
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.31-alpine AS runtime
# The base image is rebuilt upstream only now and then; take Alpine's security fixes at build time,
# so the pipeline's vulnerability scan passes. CI never takes this stage from its cache
# (no-cache-filters in pipeline.yml), or this line would keep old packages.
# Then drop back to the image's non-root user.
USER root
RUN apk upgrade --no-cache
USER 101
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /web/dist /usr/share/nginx/html
EXPOSE 8080
