import { DynamoDBService } from './dynamoDbService';

export interface ShopifyProduct {
  id: string;
  title: string;
  handle: string;
  status: 'active' | 'archived' | 'draft';
  vendor: string;
  product_type: string;
  tags: string[];
  variants: ShopifyVariant[];
  images: ShopifyProductImage[];
  options: ShopifyProductOption[];
  created_at: string;
  updated_at: string;
}

export interface ShopifyVariant {
  id: string;
  product_id: string;
  title: string;
  price: string;
  compare_at_price: string;
  sku: string;
  inventory_quantity: number;
  weight: number;
  weight_unit: string;
  selected_options: ShopifySelectedOption[];
}

export interface ShopifyProductOption {
  id: string;
  name: string;
  position: number;
  values: string[];
}

export interface ShopifySelectedOption {
  name: string;
  value: string;
}

export interface ShopifyProductImage {
  id: string;
  src: string;
  alt: string;
  position: number;
}

export interface ShopifyCollection {
  id: string;
  title: string;
  handle: string;
  updatedAt: string;
}

export class ShopifyService {
  private dynamoDbService: DynamoDBService;
  private baseUrl: string;

  constructor() {
    this.dynamoDbService = new DynamoDBService();
    this.baseUrl = 'https://don-stefani-demo-store.myshopify.com';
  }

  private async getAuthToken(): Promise<string> {
    const token = await this.dynamoDbService.getDefaultShopifyToken();
    if (!token) {
      throw new Error('No Shopify auth token found in DynamoDB');
    }
    return token.accessToken;
  }

  private async makeGraphQLQuery(query: string, variables?: any): Promise<any> {
    const accessToken = await this.getAuthToken();
    const url = `${this.baseUrl}/admin/api/2025-01/graphql.json`;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'X-Shopify-Access-Token': accessToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          query,
          variables,
        }),
      });

      if (!response.ok) {
        throw new Error(`GraphQL request failed: ${response.status} ${response.statusText}`);
      }

      const data = await response.json() as any;
      
      if (data.errors) {
        throw new Error(`GraphQL errors: ${JSON.stringify(data.errors)}`);
      }

      return data.data;
    } catch (error) {
      console.error('GraphQL query failed:', error);
      throw new Error(`GraphQL API error: ${error}`);
    }
  }

  // Get products from shop
  async getProducts(limit: number = 50, after?: string): Promise<{ products: ShopifyProduct[] }> {
    const query = `
      query GetProducts($first: Int!, $after: String) {
        products(first: $first, after: $after) {
          edges {
            node {
              id
              title
              handle
              status
              vendor
              productType
              tags
              variants(first: 10) {
                edges {
                  node {
                    id
                    title
                    price
                    compareAtPrice
                    sku
                    inventoryQuantity
                    selectedOptions {
                      name
                      value
                    }
                  }
                }
              }
              images(first: 10) {
                edges {
                  node {
                    id
                    url
                  }
                }
              }
              options {
                id
                name
                position
                values
              }
              createdAt
              updatedAt
            }
          }
          pageInfo {
            hasNextPage
            endCursor
          }
        }
      }
    `;

    const variables = { first: limit, after };
    const data = await this.makeGraphQLQuery(query, variables);
    
    const products = data.products.edges.map((edge: any) => ({
      id: edge.node.id,
      title: edge.node.title,
      handle: edge.node.handle,
      status: edge.node.status,
      vendor: edge.node.vendor,
      product_type: edge.node.productType,
      tags: edge.node.tags,
      variants: edge.node.variants.edges.map((vEdge: any) => ({
        id: vEdge.node.id,
        product_id: edge.node.id,
        title: vEdge.node.title,
        price: vEdge.node.price,
        compare_at_price: vEdge.node.compareAtPrice,
        sku: vEdge.node.sku,
        inventory_quantity: vEdge.node.inventoryQuantity,
        weight: 0, // Default value since weight field doesn't exist
        weight_unit: 'kg', // Default value since weightUnit field doesn't exist
        selected_options: vEdge.node.selectedOptions.map((so: any) => ({
          name: so.name,
          value: so.value,
        })),
      })),
      images: edge.node.images.edges.map((iEdge: any) => ({
        id: iEdge.node.id,
        src: iEdge.node.url,
        alt: '', // Default value since alt field doesn't exist
        position: 0, // Default value since position field doesn't exist
      })),
      options: edge.node.options.map((option: any) => ({
        id: option.id,
        name: option.name,
        position: option.position,
        values: option.values,
      })),
      created_at: edge.node.createdAt,
      updated_at: edge.node.updatedAt,
    }));

    return { products };
  }

  // Get collections from shop
  async getCollections(limit: number = 50): Promise<{ collections: ShopifyCollection[] }> {
    const query = `
      query GetCollections($first: Int!) {
        collections(first: $first) {
          edges {
            node {
              id
              title
              handle
              updatedAt
            }
          }
        }
      }
    `;

    const variables = { first: limit };
    const data = await this.makeGraphQLQuery(query, variables);
    
    const collections = data.collections.edges.map((edge: any) => ({
      id: edge.node.id,
      title: edge.node.title,
      handle: edge.node.handle,
      updatedAt: edge.node.updatedAt,
    }));

    return { collections };
  }

  // Get products from a specific collection
  async getProductsFromCollection(collectionId: string, limit: number = 50): Promise<{ products: ShopifyProduct[] }> {
    const query = `
      query GetCollectionProducts($id: ID!, $first: Int!) {
        collection(id: $id) {
          products(first: $first) {
            edges {
              node {
                id
                title
                handle
                status
                vendor
                productType
                tags
                variants(first: 10) {
                  edges {
                    node {
                      id
                      title
                      price
                      compareAtPrice
                      sku
                      inventoryQuantity
                      selectedOptions {
                        name
                        value
                      }
                    }
                  }
                }
                images(first: 10) {
                  edges {
                    node {
                      id
                      url
                    }
                  }
                }
                options {
                  id
                  name
                  position
                  values
                }
                createdAt
                updatedAt
              }
            }
          }
        }
      }
    `;

    const variables = { id: collectionId, first: limit };
    const data = await this.makeGraphQLQuery(query, variables);
    
    const products = data.collection.products.edges.map((edge: any) => ({
      id: edge.node.id,
      title: edge.node.title,
      handle: edge.node.handle,
      status: edge.node.status,
      vendor: edge.node.vendor,
      product_type: edge.node.productType,
      tags: edge.node.tags,
      variants: edge.node.variants.edges.map((vEdge: any) => ({
        id: vEdge.node.id,
        product_id: edge.node.id,
        title: vEdge.node.title,
        price: vEdge.node.price,
        compare_at_price: vEdge.node.compareAtPrice,
        sku: vEdge.node.sku,
        inventory_quantity: vEdge.node.inventoryQuantity,
        weight: 0, // Default value since weight field doesn't exist
        weight_unit: 'kg', // Default value since weightUnit field doesn't exist
        selected_options: vEdge.node.selectedOptions.map((so: any) => ({
          name: so.name,
          value: so.value,
        })),
      })),
      images: edge.node.images.edges.map((iEdge: any) => ({
        id: iEdge.node.id,
        src: iEdge.node.url,
        alt: '', // Default value since alt field doesn't exist
        position: 0, // Default value since position field doesn't exist
      })),
      options: edge.node.options.map((option: any) => ({
        id: option.id,
        name: option.name,
        position: option.position,
        values: option.values,
      })),
      created_at: edge.node.createdAt,
      updated_at: edge.node.updatedAt,
    }));

    return { products };
  }

  // Update product variant price using REST API (more reliable than GraphQL for mutations)
  async updateProductVariant(variantId: string, price: string): Promise<{ variant: ShopifyVariant }> {
    try {
      // Extract the numeric ID from the GraphQL ID
      const numericId = variantId.split('/').pop();
      
      if (!numericId) {
        throw new Error('Invalid variant ID format');
      }

      const accessToken = await this.getAuthToken();
      const url = `${this.baseUrl}/admin/api/2024-01/variants/${numericId}.json`;
      
      const response = await fetch(url, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Access-Token': accessToken,
        },
        body: JSON.stringify({
          variant: {
            id: numericId,
            price: price,
          },
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`REST API error: ${response.status} ${response.statusText} - ${errorText}`);
      }

      const data = await response.json() as any;
      const variant = data.variant;
      
      return {
        variant: {
          id: `gid://shopify/ProductVariant/${variant.id}`,
          product_id: variant.product_id.toString(),
          title: variant.title,
          price: variant.price,
          compare_at_price: variant.compare_at_price,
          sku: variant.sku,
          inventory_quantity: variant.inventory_quantity || 0,
          weight: variant.weight || 0,
          weight_unit: variant.weight_unit || 'kg',
          selected_options: [], // REST API doesn't provide this directly
        },
      };
    } catch (error) {
      console.error('Failed to update product variant:', error);
      throw new Error(`REST API error: ${error}`);
    }
  }

  // Get a specific product by ID
  async getProduct(productId: string): Promise<{ product: ShopifyProduct }> {
    const query = `
      query GetProduct($id: ID!) {
        product(id: $id) {
          id
          title
          handle
          status
          vendor
          productType
          tags
          variants(first: 10) {
            edges {
              node {
                id
                title
                price
                compareAtPrice
                sku
                inventoryQuantity
                selectedOptions {
                  name
                  value
                }
              }
            }
          }
          images(first: 10) {
            edges {
              node {
                id
                url
              }
            }
          }
          options {
            id
            name
            position
            values
          }
          createdAt
          updatedAt
        }
      }
    `;

    const variables = { id: productId };
    const data = await this.makeGraphQLQuery(query, variables);
    
    const product = data.product;
    return {
      product: {
        id: product.id,
        title: product.title,
        handle: product.handle,
        status: product.status,
        vendor: product.vendor,
        product_type: product.productType,
        tags: product.tags,
        variants: product.variants.edges.map((edge: any) => ({
          id: edge.node.id,
          product_id: product.id,
          title: edge.node.title,
          price: edge.node.price,
          compare_at_price: edge.node.compareAtPrice,
          sku: edge.node.sku,
          inventory_quantity: edge.node.inventoryQuantity,
          weight: 0, // Default value since weight field doesn't exist
          weight_unit: 'kg', // Default value since weightUnit field doesn't exist
          selected_options: edge.node.selectedOptions.map((so: any) => ({
            name: so.name,
            value: so.value,
          })),
        })),
        images: product.images.edges.map((iEdge: any) => ({
          id: iEdge.node.id,
          src: iEdge.node.url,
          alt: '', // Default value since alt field doesn't exist
          position: 0, // Default value since position field doesn't exist
        })),
        options: product.options.map((option: any) => ({
          id: option.id,
          name: option.name,
          position: option.position,
          values: option.values,
        })),
        created_at: product.createdAt,
        updated_at: product.updatedAt,
      },
    };
  }

  // Get a specific collection by ID
  async getCollection(collectionId: string): Promise<{ collection: ShopifyCollection }> {
    const query = `
      query GetCollection($id: ID!) {
        collection(id: $id) {
          id
          title
          handle
          updatedAt
        }
      }
    `;

    const variables = { id: collectionId };
    const data = await this.makeGraphQLQuery(query, variables);
    
    return { collection: data.collection };
  }

  // Get a specific product by handle
  async getProductByHandle(handle: string): Promise<ShopifyProduct | null> {
    const query = `
      query GetProductByHandle($handle: String!) {
        productByHandle(handle: $handle) {
          id
          title
          handle
          status
          vendor
          productType
          tags
          variants(first: 10) {
            edges {
              node {
                id
                title
                price
                compareAtPrice
                sku
                inventoryQuantity
                selectedOptions {
                  name
                  value
                }
              }
            }
          }
          images(first: 10) {
            edges {
              node {
                id
                url
              }
            }
          }
          options {
            id
            name
            position
            values
          }
          createdAt
          updatedAt
        }
      }
    `;

    try {
      const variables = { handle };
      const data = await this.makeGraphQLQuery(query, variables);
      
      if (!data.productByHandle) {
        return null;
      }

      const product = data.productByHandle;
      return {
        id: product.id,
        title: product.title,
        handle: product.handle,
        status: product.status,
        vendor: product.vendor,
        product_type: product.productType,
        tags: product.tags,
        variants: product.variants.edges.map((edge: any) => ({
          id: edge.node.id,
          product_id: product.id,
          title: edge.node.title,
          price: edge.node.price,
          compare_at_price: edge.node.compareAtPrice,
          sku: edge.node.sku,
          inventory_quantity: edge.node.inventoryQuantity,
          weight: 0, // Default value since weight field doesn't exist
          weight_unit: 'kg', // Default value since weightUnit field doesn't exist
          selected_options: edge.node.selectedOptions.map((so: any) => ({
            name: so.name,
            value: so.value,
          })),
        })),
        images: product.images.edges.map((iEdge: any) => ({
          id: iEdge.node.id,
          src: iEdge.node.url,
          alt: '', // Default value since alt field doesn't exist
          position: 0, // Default value since position field doesn't exist
        })),
        options: product.options.map((option: any) => ({
          id: option.id,
          name: option.name,
          position: option.position,
          values: option.values,
        })),
        created_at: product.createdAt,
        updated_at: product.updatedAt,
      };
    } catch (error) {
      console.error(`Error getting product by handle ${handle}:`, error);
      return null;
    }
  }
}
