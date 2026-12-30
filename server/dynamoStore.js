// Same interface as memoryStore.js, backed by one DynamoDB table. Rooms are
// gzipped so that a save costs one or two write units.
const { gunzipSync, gzipSync } = require('zlib');
// Provided by the Lambda runtime.
const {
  DeleteItemCommand,
  DynamoDBClient,
  GetItemCommand,
  PutItemCommand,
} = require('@aws-sdk/client-dynamodb');

const TTL_SECONDS = 6 * 60 * 60;

function createDynamoStore(TableName, client = new DynamoDBClient({ maxAttempts: 6 })) {
  const now = () => Math.floor(Date.now() / 1000);
  const roomKey = (pin) => ({ pk: { S: `room#${pin}` } });
  const seatKey = (conn) => ({ pk: { S: `conn#${conn}` } });
  const expiry = () => ({ expiresAt: { N: String(now() + TTL_SECONDS) } });

  const get = async (Key) => {
    const { Item } = await client.send(
      new GetItemCommand({ TableName, Key, ConsistentRead: true })
    );
    // DynamoDB can take days to delete expired items.
    return Item && Number(Item.expiresAt.N) > now() ? Item : null;
  };

  const roomItem = (room, version) => ({
    ...roomKey(room.pin),
    ...expiry(),
    version: { N: String(version) },
    data: { B: gzipSync(JSON.stringify(room)) },
  });

  const ifCondition = async (command) => {
    try {
      await client.send(command);
      return true;
    } catch (error) {
      if (error.name === 'ConditionalCheckFailedException') return false;
      throw error;
    }
  };

  return {
    async getSeat(conn) {
      const item = await get(seatKey(conn));
      return item && { pin: item.pin.S, playerId: item.playerId.S };
    },
    async setSeat(conn, seat) {
      if (!seat) {
        await client.send(new DeleteItemCommand({ TableName, Key: seatKey(conn) }));
        return;
      }
      const Item = {
        ...seatKey(conn),
        ...expiry(),
        pin: { S: seat.pin },
        playerId: { S: seat.playerId },
      };
      await client.send(new PutItemCommand({ TableName, Item }));
    },
    async getRoom(pin) {
      const item = await get(roomKey(pin));
      return (
        item && { version: Number(item.version.N), room: JSON.parse(gunzipSync(item.data.B)) }
      );
    },
    createRoom: (room) =>
      ifCondition(
        new PutItemCommand({
          TableName,
          Item: roomItem(room, 1),
          ConditionExpression: 'attribute_not_exists(pk) OR expiresAt < :now',
          ExpressionAttributeValues: { ':now': { N: String(now()) } },
        })
      ),
    saveRoom(pin, room, version) {
      const condition = {
        TableName,
        ConditionExpression: '#version = :version',
        ExpressionAttributeNames: { '#version': 'version' },
        ExpressionAttributeValues: { ':version': { N: String(version) } },
      };
      return ifCondition(
        room.players.length === 0
          ? new DeleteItemCommand({ ...condition, Key: roomKey(pin) })
          : new PutItemCommand({ ...condition, Item: roomItem(room, version + 1) })
      );
    },
  };
}

module.exports = { createDynamoStore };
