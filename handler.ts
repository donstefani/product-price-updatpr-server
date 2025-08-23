import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { ShopifyService } from './src/services/shopifyService';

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
   