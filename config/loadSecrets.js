// loadSecrets.js
const { SecretsManagerClient, GetSecretValueCommand } = require("@aws-sdk/client-secrets-manager");

/**
 * Load secrets from AWS Secrets Manager and set them as environment variables
 * @param {string} secretName - The name of the secret in AWS Secrets Manager
 * @param {string} region - AWS region (default: 'ap-south-1')
 */
async function loadSecrets(secretName, region = "ap-south-1") {
    const client = new SecretsManagerClient({ region });
    try {
        const command = new GetSecretValueCommand({ SecretId: secretName });
        const response = await client.send(command);
        if (response.SecretString) {
            const secretData = JSON.parse(response.SecretString);
            // Set each key in process.env
            Object.entries(secretData).forEach(([key, value]) => {
                if(key && key === 'username'){
                    process.env['DB_USER'] = value;
                }else if(key && key === 'password'){
                    process.env['DB_PASSWORD'] = value;
                }else if(key && key === 'host'){
                    process.env['DB_HOST'] = value;
                }else if(key && key === 'dbname'){
                    process.env['DB_NAME'] = value;
                }
            });
            console.log(secretData)
            console.log(`✅ Secrets from ${secretName} loaded successfully.`);
        }
    } catch (err) {
        console.error("❌ Error loading secrets from AWS Secrets Manager:", err);
    }
}

module.exports = { loadSecrets };