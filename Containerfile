# Built on your computer by deploy/deploy.sh, then sent to the Raspberry Pi.
# .env is never copied in: it's mounted at run time. config.local.js is, so don't publish the image.
FROM docker.io/library/node:24-alpine
WORKDIR /app
COPY package.json *.mjs config.*.js ./
COPY public ./public
CMD ["node", "--env-file-if-exists=.env", "server.mjs"]
