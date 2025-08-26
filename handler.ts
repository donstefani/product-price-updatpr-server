import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { ShopifyService } from './src/services/shopifyService';
import { DynamoDBService, PriceChangeOperation } from './src/services/dynamoDbService';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { v4 as uuidv4 } from 'uuid';

// Test function
export const hello = async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
  console.log("Hello Don, this is a test Lambda!");
  
  // Handle CORS preflight
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': event.headers.origin || '*',
        'Access-Control-Allow-Headers': '*',
        'Access-Control-Allow-Methods': '*',
        'Access-Control-Max-Age': '86400',
      },
      body: '',
    };
  }
  
  return {
    statusCode: 200,
    headers: {
      'Access-Control-Allow-Origin': event.headers.origin || '*',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': '*',
      'Access-Control-Max-Age': '86400',
    },
    body: JSON.stringify({ message: "Hello Don Stefani, this is a test Lambda!" }),
  };
};

// Shopify API proxy function
export const shopifyProxy = async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
  const headers = {
    'Access-Control-Allow-Origin': event.headers.origin || '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': '*',
    'Access-Control-Max-Age': '86400',
  };

  // Handle CORS preflight requests
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers,
      body: '',
    };
  }

  try {
    const shopifyService = new ShopifyService();
    const path = event.path;
    const queryString = event.queryStringParameters ? 
      '?' + new URLSearchParams(event.queryStringParameters as Record<string, string>).toString() : '';

    console.log(`Shopify API call: ${event.httpMethod} ${path}${queryString}`);

    let result: any;

    switch (event.httpMethod) {
      case 'GET':
        if (path.includes('/api/shopify/products')) {
          const limit = event.queryStringParameters?.limit ? parseInt(event.queryStringParameters.limit) : 50;
          const after = event.queryStringParameters?.after;
          const collectionId = event.queryStringParameters?.collection_id;
          const productId = event.queryStringParameters?.id;
          
          if (productId) {
            result = await shopifyService.getProduct(productId);
          } else if (collectionId) {
            result = await shopifyService.getProductsFromCollection(collectionId, limit);
          } else {
            result = await shopifyService.getProducts(limit, after);
          }
        } else if (path.includes('/api/shopify/collections')) {
          const limit = event.queryStringParameters?.limit ? parseInt(event.queryStringParameters.limit) : 50;
          const collectionId = event.queryStringParameters?.id;
          
          if (collectionId) {
            result = await shopifyService.getCollection(collectionId);
          } else {
            result = await shopifyService.getCollections(limit);
          }
        } else {
          throw new Error(`Unsupported GET endpoint: ${path}`);
        }
        break;

      case 'PUT':
        if (path.match(/\/api\/shopify\/variants\/\d+$/)) {
          const variantId = path.split('/').pop();
          const body = JSON.parse(event.body || '{}');
          const price = body.price;
          
          if (!price) {
            throw new Error('Price is required for variant update');
          }
          
          result = await shopifyService.updateProductVariant(variantId!, price);
        } else {
          throw new Error(`Unsupported PUT endpoint: ${path}`);
        }
        break;

      default:
        throw new Error(`Unsupported HTTP method: ${event.httpMethod}`);
    }

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify(result),
    };

  } catch (error) {
    console.error('Shopify proxy error:', error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ 
        error: 'Internal server error',
        message: error instanceof Error ? error.message : 'Unknown error'
      }),
    };
  }
};

// CSV processor function (placeholder for now)
export const csvProcessor = async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
  const headers = {
    'Access-Control-Allow-Origin': event.headers.origin || '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': '*',
    'Access-Control-Max-Age': '86400',
  };

  // Handle CORS preflight requests
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers,
      body: '',
    };
  }

  try {
    // TODO: Implement CSV processing functionality
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ message: 'CSV processor endpoint - implementation coming soon' }),
    };
  } catch (error) {
    console.error('CSV processor error:', error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ 
        error: 'Internal server error',
        message: error instanceof Error ? error.message : 'Unknown error'
      }),
    };
  }
};
   
// Price change processor function
export const priceChangeProcessor = async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
  const headers = {
    'Access-Control-Allow-Origin': event.headers.origin || '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': '*',
    'Access-Control-Max-Age': '86400',
  };

  // Handle CORS preflight requests
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers,
      body: '',
    };
  }

  try {
    const dynamoService = new DynamoDBService();
    const shopifyService = new ShopifyService();
    const s3Client = new S3Client({ region: process.env.REGION || 'us-east-2' });
    const bucketName = 'product-price-updater'; // Hardcoded for testing

    const path = event.path;
    console.log(`Price change processor: ${event.httpMethod} ${path}`);

    switch (event.httpMethod) {
      case 'POST':
        if (path === '/api/price-change/process') {
          return await handlePriceChangeProcess(event, dynamoService, shopifyService, s3Client, bucketName);
        }
        break;

      case 'GET':
        if (path === '/api/price-change/history') {
          return await handleGetHistory(event, dynamoService);
        } else if (path.match(/\/api\/price-change\/rollback\/[^\/]+$/)) {
          const operationId = path.split('/').pop();
          return await handleGetRollbackData(event, operationId!, dynamoService, s3Client, bucketName);
        } else if (path.match(/\/api\/price-change\/repeat\/[^\/]+$/)) {
          const operationId = path.split('/').pop();
          return await handleGetRepeatData(event, operationId!, dynamoService, s3Client, bucketName);
        }
        break;

      default:
        throw new Error(`Unsupported HTTP method: ${event.httpMethod}`);
    }

    throw new Error(`Unsupported endpoint: ${path}`);

  } catch (error) {
    console.error('Price change processor error:', error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ 
        error: 'Internal server error',
        message: error instanceof Error ? error.message : 'Unknown error'
      }),
    };
  }
};

// Helper function to handle price change processing
async function handlePriceChangeProcess(
  event: APIGatewayProxyEvent,
  dynamoService: DynamoDBService,
  shopifyService: ShopifyService,
  s3Client: S3Client,
  bucketName: string
): Promise<APIGatewayProxyResult> {
  const body = JSON.parse(event.body || '{}');
  const { csvData, userId, userName, collectionName } = body;

  if (!csvData || !userId || !userName || !collectionName) {
    return {
      statusCode: 400,
      headers: {
        'Access-Control-Allow-Origin': event.headers.origin || '*',
        'Access-Control-Allow-Headers': '*',
        'Access-Control-Allow-Methods': '*',
      },
      body: JSON.stringify({ error: 'Missing required fields: csvData, userId, userName, collectionName' }),
    };
  }

  const operationId = uuidv4();
  const timestamp = new Date().toISOString();
  const shopDomain = 'don-stefani-demo-store.myshopify.com';

  // Create operation record
  const operation: PriceChangeOperation = {
    operationId,
    timestamp,
    shopDomain,
    userId,
    userName,
    collectionName,
    beforeSnapshotS3Key: `snapshots/before/${operationId}-${timestamp.replace(/[:.]/g, '-')}.csv`,
    afterSnapshotS3Key: `snapshots/after/${operationId}-${timestamp.replace(/[:.]/g, '-')}.csv`,
    status: 'pending',
    productsUpdated: 0,
    totalPriceChanges: 0,
  };

  try {
    // Save initial operation record
    await dynamoService.savePriceChangeOperation(operation);

    // Update status to processing
    operation.status = 'processing';
    await dynamoService.savePriceChangeOperation(operation);

    // Create before snapshot
    const beforeSnapshot = await createBeforeSnapshot(csvData, shopifyService);
    await uploadToS3(s3Client, bucketName, operation.beforeSnapshotS3Key, beforeSnapshot);

    // Process price changes
    const { updatedProducts, totalChanges } = await processPriceChanges(csvData, shopifyService);

    // Create after snapshot
    const afterSnapshot = await createAfterSnapshot(csvData, shopifyService);
    await uploadToS3(s3Client, bucketName, operation.afterSnapshotS3Key, afterSnapshot);

    // Update operation record with results
    operation.status = 'completed';
    operation.productsUpdated = updatedProducts;
    operation.totalPriceChanges = totalChanges;
    await dynamoService.savePriceChangeOperation(operation);

    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': event.headers.origin || '*',
        'Access-Control-Allow-Headers': '*',
        'Access-Control-Allow-Methods': '*',
      },
      body: JSON.stringify({
        success: true,
        operationId,
        productsUpdated: updatedProducts,
        totalPriceChanges: totalChanges,
        beforeSnapshotUrl: operation.beforeSnapshotS3Key,
        afterSnapshotUrl: operation.afterSnapshotS3Key,
      }),
    };

  } catch (error) {
    // Update operation record with error
    operation.status = 'failed';
    operation.errorMessage = error instanceof Error ? error.message : 'Unknown error';
    await dynamoService.savePriceChangeOperation(operation);

    throw error;
  }
}

// Helper function to handle getting operation history
async function handleGetHistory(
  event: APIGatewayProxyEvent,
  dynamoService: DynamoDBService
): Promise<APIGatewayProxyResult> {
  const shopDomain = event.queryStringParameters?.shopDomain || 'don-stefani-demo-store.myshopify.com';
  const userId = event.queryStringParameters?.userId;
  const limit = event.queryStringParameters?.limit ? parseInt(event.queryStringParameters.limit) : 50;

  let operations: PriceChangeOperation[];

  if (userId) {
    operations = await dynamoService.getPriceChangeHistoryByUser(userId, limit);
  } else {
    operations = await dynamoService.getPriceChangeHistoryByShop(shopDomain, limit);
  }

  return {
    statusCode: 200,
    headers: {
      'Access-Control-Allow-Origin': event.headers.origin || '*',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': '*',
    },
    body: JSON.stringify({ operations }),
  };
}

// Helper function to handle getting rollback data
async function handleGetRollbackData(
  event: APIGatewayProxyEvent,
  operationId: string,
  dynamoService: DynamoDBService,
  s3Client: S3Client,
  bucketName: string
): Promise<APIGatewayProxyResult> {
  const operation = await dynamoService.getPriceChangeOperation(operationId);
  
  if (!operation) {
    return {
      statusCode: 404,
      headers: {
        'Access-Control-Allow-Origin': event.headers.origin || '*',
        'Access-Control-Allow-Headers': '*',
        'Access-Control-Allow-Methods': '*',
      },
      body: JSON.stringify({ error: 'Operation not found' }),
    };
  }

  // Get the before snapshot CSV from S3
  const beforeSnapshot = await getFromS3(s3Client, bucketName, operation.beforeSnapshotS3Key);

  return {
    statusCode: 200,
    headers: {
      'Access-Control-Allow-Origin': event.headers.origin || '*',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': '*',
    },
    body: JSON.stringify({
      operation,
      rollbackData: beforeSnapshot,
    }),
  };
}

// Helper function to handle getting repeat data
async function handleGetRepeatData(
  event: APIGatewayProxyEvent,
  operationId: string,
  dynamoService: DynamoDBService,
  s3Client: S3Client,
  bucketName: string
): Promise<APIGatewayProxyResult> {
  const operation = await dynamoService.getPriceChangeOperation(operationId);
  
  if (!operation) {
    return {
      statusCode: 404,
      headers: {
        'Access-Control-Allow-Origin': event.headers.origin || '*',
        'Access-Control-Allow-Headers': '*',
        'Access-Control-Allow-Methods': '*',
      },
      body: JSON.stringify({ error: 'Operation not found' }),
    };
  }

  // Get the after snapshot CSV from S3
  const afterSnapshot = await getFromS3(s3Client, bucketName, operation.afterSnapshotS3Key);

  return {
    statusCode: 200,
    headers: {
      'Access-Control-Allow-Origin': event.headers.origin || '*',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': '*',
    },
    body: JSON.stringify({
      operation,
      repeatData: afterSnapshot,
    }),
  };
}

// Helper functions for S3 operations
async function uploadToS3(s3Client: S3Client, bucketName: string, key: string, data: string): Promise<void> {
  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: key,
    Body: data,
    ContentType: 'text/csv',
  });
  await s3Client.send(command);
}

async function getFromS3(s3Client: S3Client, bucketName: string, key: string): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: bucketName,
    Key: key,
  });
  const response = await s3Client.send(command);
  return await response.Body?.transformToString() || '';
}

// Helper functions for snapshot creation and price processing
async function createBeforeSnapshot(csvData: any[], shopifyService: ShopifyService): Promise<string> {
  try {
    console.log('Creating before snapshot...');
    
    // Get current product data from Shopify for all products in the CSV
    const beforeData: any[] = [];
    
    for (const row of csvData) {
      if (row.Handle && row['Variant Price']) {
        try {
          // Get current product data from Shopify
          const product = await shopifyService.getProductByHandle(row.Handle);
          if (product) {
            beforeData.push({
              Handle: row.Handle,
              Title: product.title,
              'Variant Price': product.variants?.[0]?.price || row['Variant Price'],
              'Variant ID': product.variants?.[0]?.id,
              'Product ID': product.id,
              'Snapshot Timestamp': new Date().toISOString()
            });
          }
        } catch (error) {
          console.warn(`Failed to get product data for handle: ${row.Handle}`, error);
          // Include the row anyway with available data
          beforeData.push({
            Handle: row.Handle,
            Title: row.Title || 'Unknown',
            'Variant Price': row['Variant Price'],
            'Variant ID': '',
            'Product ID': '',
            'Snapshot Timestamp': new Date().toISOString()
          });
        }
      }
    }
    
    // Convert to CSV format
    const csvHeaders = ['Handle', 'Title', 'Variant Price', 'Variant ID', 'Product ID', 'Snapshot Timestamp'];
    const csvContent = [
      csvHeaders.join(','),
      ...beforeData.map(row => csvHeaders.map(header => `"${row[header] || ''}"`).join(','))
    ].join('\n');
    
    console.log(`Created before snapshot with ${beforeData.length} products`);
    return csvContent;
  } catch (error) {
    console.error('Error creating before snapshot:', error);
    throw new Error(`Failed to create before snapshot: ${error}`);
  }
}

async function createAfterSnapshot(csvData: any[], shopifyService: ShopifyService): Promise<string> {
  try {
    console.log('Creating after snapshot...');
    
    // Get updated product data from Shopify for all products in the CSV
    const afterData: any[] = [];
    
    for (const row of csvData) {
      if (row.Handle && row['Variant Price']) {
        try {
          // Get updated product data from Shopify
          const product = await shopifyService.getProductByHandle(row.Handle);
          if (product) {
            afterData.push({
              Handle: row.Handle,
              Title: product.title,
              'Variant Price': product.variants?.[0]?.price || row['Variant Price'],
              'Variant ID': product.variants?.[0]?.id,
              'Product ID': product.id,
              'Snapshot Timestamp': new Date().toISOString()
            });
          }
        } catch (error) {
          console.warn(`Failed to get updated product data for handle: ${row.Handle}`, error);
          // Include the row anyway with available data
          afterData.push({
            Handle: row.Handle,
            Title: row.Title || 'Unknown',
            'Variant Price': row['Variant Price'],
            'Variant ID': '',
            'Product ID': '',
            'Snapshot Timestamp': new Date().toISOString()
          });
        }
      }
    }
    
    // Convert to CSV format
    const csvHeaders = ['Handle', 'Title', 'Variant Price', 'Variant ID', 'Product ID', 'Snapshot Timestamp'];
    const csvContent = [
      csvHeaders.join(','),
      ...afterData.map(row => csvHeaders.map(header => `"${row[header] || ''}"`).join(','))
    ].join('\n');
    
    console.log(`Created after snapshot with ${afterData.length} products`);
    return csvContent;
  } catch (error) {
    console.error('Error creating after snapshot:', error);
    throw new Error(`Failed to create after snapshot: ${error}`);
  }
}

async function processPriceChanges(csvData: any[], shopifyService: ShopifyService): Promise<{ updatedProducts: number; totalChanges: number }> {
  try {
    console.log('Processing price changes...');
    console.log('Input CSV data:', JSON.stringify(csvData, null, 2));
    
    let updatedProducts = 0;
    let totalChanges = 0;
    const results: { success: boolean; handle: string; message: string }[] = [];
    
    for (const row of csvData) {
      console.log('Processing row:', JSON.stringify(row, null, 2));
      console.log('Checking conditions: Handle=', !!row.Handle, 'Variant Price=', !!row['Variant Price'], 'Variant ID=', !!row['Variant ID']);
      
      if (row.Handle && row['Variant Price'] && row['Variant ID']) {
        try {
          const variantId = row['Variant ID'];
          const newPrice = parseFloat(row['Variant Price']);
          
          if (isNaN(newPrice)) {
            console.warn(`Invalid price for product ${row.Handle}: ${row['Variant Price']}`);
            results.push({
              success: false,
              handle: row.Handle,
              message: `Invalid price: ${row['Variant Price']}`
            });
            continue;
          }
          
          // Update the variant price in Shopify
          console.log(`Attempting to update variant ${variantId} to price ${newPrice}`);
          const updateResult = await shopifyService.updateProductVariant(variantId, newPrice.toString());
          console.log('Update result:', JSON.stringify(updateResult, null, 2));
          
          updatedProducts++;
          totalChanges++;
          results.push({
            success: true,
            handle: row.Handle,
            message: `Price updated to $${newPrice}`
          });
          
          console.log(`Updated price for ${row.Handle} to $${newPrice}`);
          
          // Add a small delay to avoid rate limiting
          await new Promise(resolve => setTimeout(resolve, 100));
          
        } catch (error) {
          console.error(`Failed to update price for ${row.Handle}:`, error);
          results.push({
            success: false,
            handle: row.Handle,
            message: error instanceof Error ? error.message : 'Unknown error'
          });
        }
      } else {
        console.warn(`Missing required data for product: ${row.Handle}`);
        results.push({
          success: false,
          handle: row.Handle || 'Unknown',
          message: 'Missing Handle, Variant Price, or Variant ID'
        });
      }
    }
    
    console.log(`Price change processing complete. Updated ${updatedProducts} products with ${totalChanges} total changes.`);
    console.log('Results:', results);
    
    return { updatedProducts, totalChanges };
  } catch (error) {
    console.error('Error processing price changes:', error);
    throw new Error(`Failed to process price changes: ${error}`);
  }
}
   