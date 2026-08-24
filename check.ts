import mongoose from 'mongoose';

async function run() {
  await mongoose.connect('mongodb+srv://fawe:fawe_dev@cluster0.qjjmhht.mongodb.net/test?appName=Cluster0');
  const db = mongoose.connection.db;

  const sections = await db!.collection('sections').find({}).toArray();
  const lessons = await db!.collection('lessons').find({}).toArray();

  console.log(`Found ${sections.length} sections`);
  console.log(`Found ${lessons.length} lessons`);
  if (lessons.length > 0) {
      console.log('First lesson isPublished:', lessons[0].isPublished);
      console.log('First section isPublished:', sections[0].isPublished);
  }
  process.exit(0);
}
run();
