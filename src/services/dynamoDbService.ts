import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand } from '@aws-sdk/lib-dynamodb';

export interface ShopifyToken {
  shopDomain: string;
  accessToken: string;
  scope: string;
  createdAt: string;
  updatedAt: string;
}

export class DynamoDBService {
  private client: DynamoDBDocumentClient;
  private tableName: string;

  constructor() {
    const dynamoClient = new DynamoDBClient({
      region: process.env.REGION || 'us-east-2',
    });
    
    this.client = DynamoDBDocumentClient.from(dynamoClient);
    
    // Handle case where env var might not be resolved properly
    let tableName = process.env.AWS_DYNAMODB_TABLE;
    if (tableName && tableName.includes('${env.')) {
      tableName = 'shopify-connector-tokens'; // Fallback to hardcoded value
    }
    this.tableName = tableName || 'shopify-connector-tokens';
    
    console.log('DynamoDB table name:', this.tableName);
  }

  async getShopifyToken(shopDomain: string): Promise<ShopifyToken | null> {
    try {
      const command = new GetCommand({
        TableName: this.tableName,
        Key: {
          shopDomain: shopDomain,
        },
      });

      const response = await this.client.send(command);
      
      if (!response.Item) {
        console.log(`No token found for shop domain: ${shopDomain}`);
        return null;
      }

      return response.Item as ShopifyToken;
    } catch (error) {
      console.error('Error retrieving Shopify token from DynamoDB:', error);
      throw new Error(`Failed to retrieve Shopify token: ${error}`);
    }
  }

  async getDefaultShopifyToken(): Promise<ShopifyToken | null> {
    // Get the token for your demo store
    return this.getShopifyToken('don-stefani-demo-store.myshopify.com');
  }
}
