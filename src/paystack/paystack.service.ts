import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { createHmac, timingSafeEqual } from 'crypto';

export interface PaystackTransaction {
  status: string;
  reference: string;
  /** In kobo */
  amount: number;
  currency: string;
  metadata?: Record<string, unknown> | string | null;
}

@Injectable()
export class PaystackService {
  constructor(private readonly config: ConfigService) {}

  private secretKey(): string {
    const key = this.config.get<string>('paystack.secretKey');
    if (!key) throw new ServiceUnavailableException('Payments are not configured yet.');
    return key;
  }

  /** Starts a checkout and returns the Paystack payment page address. */
  async initialize(input: {
    email: string;
    amountKobo: number;
    callbackUrl: string;
    metadata: Record<string, unknown>;
  }): Promise<{ authorizationUrl: string; reference: string }> {
    try {
      const response = await axios.post(
        'https://api.paystack.co/transaction/initialize',
        {
          email: input.email,
          amount: input.amountKobo,
          currency: 'NGN',
          callback_url: input.callbackUrl,
          metadata: input.metadata,
        },
        { headers: { Authorization: `Bearer ${this.secretKey()}`, 'Content-Type': 'application/json' } },
      );
      if (!response.data?.status) throw new Error(response.data?.message ?? 'Paystack refused the request');
      return { authorizationUrl: response.data.data.authorization_url, reference: response.data.data.reference };
    } catch (error: any) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new BadRequestException(`The payment page didn't open: ${error.response?.data?.message ?? error.message}`);
    }
  }

  async verify(reference: string): Promise<PaystackTransaction> {
    try {
      const response = await axios.get(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
        headers: { Authorization: `Bearer ${this.secretKey()}` },
      });
      return response.data.data as PaystackTransaction;
    } catch (error: any) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new BadRequestException(`The payment couldn't be checked: ${error.response?.data?.message ?? error.message}`);
    }
  }

  /** True if the webhook really came from Paystack */
  isValidSignature(rawBody: Buffer, signature: string): boolean {
    const expected = createHmac('sha512', this.secretKey()).update(rawBody).digest('hex');
    const left = Buffer.from(expected);
    const right = Buffer.from(signature ?? '');
    return left.length === right.length && timingSafeEqual(left, right);
  }

  readMetadata(raw: PaystackTransaction['metadata']): Record<string, any> {
    if (!raw) return {};
    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw);
      } catch {
        return {};
      }
    }
    return raw;
  }
}
