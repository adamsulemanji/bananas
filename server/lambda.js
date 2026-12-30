// Entry point for the API Gateway WebSocket API.
const {
  ApiGatewayManagementApiClient,
  PostToConnectionCommand,
} = require('@aws-sdk/client-apigatewaymanagementapi');
const { createDynamoStore } = require('./dynamoStore');
const { createGameService } = require('./gameService');

const gateway = new ApiGatewayManagementApiClient({ endpoint: process.env.CALLBACK_URL });

async function send(ConnectionId, message) {
  try {
    await gateway.send(new PostToConnectionCommand({ ConnectionId, Data: JSON.stringify(message) }));
    return true;
  } catch (error) {
    if (error.name !== 'GoneException') console.error('Could not deliver a message:', error);
    // Only a closed connection should cost a player their seat.
    return error.name !== 'GoneException';
  }
}

const service = createGameService({ store: createDynamoStore(process.env.TABLE_NAME), send });

exports.handler = async ({ requestContext: { connectionId, eventType }, body }) => {
  if (eventType === 'DISCONNECT') await service.disconnect(connectionId);
  else await service.handle(connectionId, body);
  return { statusCode: 200 };
};
