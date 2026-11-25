/* Prints every model's fields, types, required flags, enums, defaults and references. Reads only. */
const path = require('path');
const fs = require('fs');

process.env.REMINDERS_ENABLED = 'false';
process.env.PEER_REVIEW_SWEEP_ENABLED = 'false';
process.env.DEADLINE_REMINDERS_ENABLED = 'false';

function loadAppModule() {
  for (const candidate of ['../dist/app.module', '../dist/src/app.module']) {
    try {
      return require(candidate);
    } catch (error) {
      if (error.code !== 'MODULE_NOT_FOUND' || !String(error.message).includes('app.module')) throw error;
    }
  }
  throw new Error('Could not find the built app. Run npm run build first.');
}

(async () => {
  const { NestFactory } = require('@nestjs/core');
  const { getConnectionToken } = require('@nestjs/mongoose');
  const { AppModule } = loadAppModule();
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const connection = app.get(getConnectionToken());
  const lines = [];

  const describe = (schema, prefix, depth) => {
    schema.eachPath((name, type) => {
      if (name === '__v') return;
      const options = type.options || {};
      const bits = [type.instance];
      if (options.required) bits.push('required');
      if (type.enumValues && type.enumValues.length) bits.push('enum=' + JSON.stringify(type.enumValues));
      const ref = options.ref || (Array.isArray(options.type) && options.type[0] && options.type[0].ref) || (type.caster && type.caster.options && type.caster.options.ref);
      if (ref) bits.push('ref=' + ref);
      if (options.default !== undefined && typeof options.default !== 'function') bits.push('default=' + JSON.stringify(options.default));
      if (options.unique) bits.push('unique');
      lines.push(prefix + name + ': ' + bits.join(' '));
      if (type.schema && depth < 3) describe(type.schema, prefix + name + '.', depth + 1);
    });
  };

  for (const name of Object.keys(connection.models).sort()) {
    const model = connection.models[name];
    lines.push('');
    lines.push('## ' + name + ' (collection: ' + model.collection.collectionName + ', ' + (await model.estimatedDocumentCount()) + ' documents)');
    describe(model.schema, '  ', 0);
  }

  const collections = (await connection.db.listCollections().toArray()).map((item) => item.name).sort();
  const known = new Set(Object.values(connection.models).map((model) => model.collection.collectionName));
  lines.push('');
  lines.push('## Collections in the database without a model: ' + (collections.filter((item) => !known.has(item)).join(', ') || 'none'));
  lines.push('## Database name: ' + connection.db.databaseName);

  fs.writeFileSync(path.join(__dirname, '..', 'schema-report.txt'), lines.join('\n'));
  console.log('Wrote schema-report.txt');
  await app.close();
  process.exit(0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});