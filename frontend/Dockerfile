# Image of the front: static files only, served by nginx. Built from frontend/ alone:
#   docker build frontend
FROM node:24-slim AS build
WORKDIR /src
COPY . .
# The pnpm that package.json declares, without the integrity suffix it may carry.
RUN npm install --global --no-fund --no-audit \
    "$(node --print "require('./package.json').packageManager.split('+')[0]")"
RUN --mount=type=cache,target=/pnpm/store pnpm install --frozen-lockfile --store-dir /pnpm/store
RUN pnpm build

# /config.js is not in the image (.dockerignore): each environment mounts its own on
# /usr/share/nginx/html/config.js. Without it, the app shows its configuration error page.
FROM nginxinc/nginx-unprivileged:1.30-alpine-slim
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/dist/ /usr/share/nginx/html/
USER 101
EXPOSE 8080
