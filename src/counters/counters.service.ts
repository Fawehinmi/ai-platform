import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Counter, CounterDocument } from './counter.schema';

@Injectable()
export class CountersService {
  constructor(@InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>) {}

  /** The next number in a sequence. Safe when many requests ask at once. */
  async next(key: string): Promise<number> {
    const counter = await this.counterModel
      .findOneAndUpdate({ key }, { $inc: { seq: 1 } }, { upsert: true, new: true })
      .exec();
    return counter!.seq;
  }
}
