import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, ScanCommand } from '@aws-sdk/lib-dynamodb';

export interface ShopifyToken {
  shopDomain: string;
  accessToken: string;
  scope: string;
  createdAt: string;
  updatedAt: string;
}

export interface PriceChangeOperation {
  operationId: string;
  timestamp: string;
  shopDomain: string;
  userId: string;
  userName: string;
  collectionName: string;
  beforeSnapshotS3Key: string;
  afterSnapshotS3Key: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  productsUpdated: number;
  totalPriceChanges: number;
  errorMessage?: string;
}

export class DynamoDBService {
  private client: DynamoDBDocumentClient;
  private tableName: string;
  private priceHistoryTableName: string;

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
    
    // Price history table name
    let priceHistoryTableName = process.env.AWS_DYNAMODB_PRICE_HISTORY_TABLE;
    if (priceHistoryTableName && priceHistoryTableName.includes('${env.')) {
      priceHistoryTableName = 'price-change-history'; // Fallback to hardcoded value
    }
    this.priceHistoryTableName = priceHistoryTableName || 'price-change-history';
    
    console.log('DynamoDB table name:', this.tableName);
    console.log('Price history table name:', this.priceHistoryTableName);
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

  // Price Change History Methods
  async savePriceChangeOperation(operation: PriceChangeOperation): Promise<void> {
    try {
      const command = new PutCommand({
        TableName: this.priceHistoryTableName,
        Item: operation,
      });

      await this.client.send(command);
      console.log(`Saved price change operation: ${operation.operationId}`);
    } catch (error) {
      console.error('Error saving price change operation to DynamoDB:', error);
      throw new Error(`Failed to save price change operation: ${error}`);
    }
  }

  async getPriceChangeOperation(operationId: string): Promise<PriceChangeOperation | null> {
    try {
      const command = new GetCommand({
        TableName: this.priceHistoryTableName,
        Key: {
          operationId: operationId,
        },
      });

      const response = await this.client.send(command);
      
      if (!response.Item) {
        console.log(`No operation found for ID: ${operationId}`);
        return null;
      }

      return response.Item as PriceChangeOperation;
    } catch (error) {
      console.error('Error retrieving price change operation from DynamoDB:', error);
      throw new Error(`Failed to retrieve price change operation: ${error}`);
    }
  }

  async getPriceChangeHistoryByShop(shopDomain: string, limit: number = 50): Promise<PriceChangeOperation[]> {
    try {
      const command = new QueryCommand({
        TableName: this.priceHistoryTableName,
        IndexName: 'ShopDomainTimestampIndex',
        KeyConditionExpression: 'shopDomain = :shopDomain',
        ExpressionAttributeValues: {
          ':shopDomain': shopDomain,
        },
        ScanIndexForward: false, // Most recent first
        Limit: limit,
      });

      const response = await this.client.send(command);
      return (response.Items || []) as PriceChangeOperation[];
    } catch (error) {
      console.error('Error querying price change history by shop:', error);
      throw new Error(`Failed to query price change history: ${error}`);
    }
  }

  async getPriceChangeHistoryByUser(userId: string, limit: number = 50): Promise<PriceChangeOperation[]> {
    try {
      const command = new QueryCommand({
        TableName: this.priceHistoryTableName,
        IndexName: 'UserIdTimestampIndex',
        KeyConditionExpression: 'userId = :userId',
        ExpressionAttributeValues: {
          ':userId': userId,
        },
        ScanIndexForward: false, // Most recent first
        Limit: limit,
      });

      const response = await this.client.send(command);
      return (response.Items || []) as PriceChangeOperation[];
    } catch (error) {
      console.error('Error querying price change history by user:', error);
      throw new Error(`Failed to query price change history: ${error}`);
    }
  }

  async getAllPriceChangeHistory(limit: number = 100): Promise<PriceChangeOperation[]> {
    try {
      const command = new ScanCommand({
        TableName: this.priceHistoryTableName,
        Limit: limit,
      });

      const response = await this.client.send(command);
      const operations = (response.Items || []) as PriceChangeOperation[];
      
      // Sort by timestamp descending (most recent first)
      return operations.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    } catch (error) {
      console.error('Error scanning price change history:', error);
      throw new Error(`Failed to scan price change history: ${error}`);
    }
  }
}
