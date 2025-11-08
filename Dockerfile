# Use the official Node.js image from Docker Hub
FROM bitnami/node:18

# Set the working directory inside the container
WORKDIR /app

# Copy package.json and package-lock.json (if available) to install dependencies
COPY package*.json ./

# Install dependencies
RUN npm install --only=production

# Copy the rest of the application files into the container
COPY . .

# Expose the port your Node.js service runs on
EXPOSE 7300

# Command to run the application
CMD ["node", "app.js"]