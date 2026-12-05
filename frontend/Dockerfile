# FROM node:alpine:24 as build
# workdir /app
# copy package.json package-lock.json ./
# run npm ci

# FROM node:alpine:24 as runtime
# workdir /app
# copy --from=build /app/node_modules ./node_modules
# copy . .
# run npm run build
# expose 3000
# entrypoint ["node", "dist/main.js"]
# cmd ["npm", "run", "start"] 
