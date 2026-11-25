import { IsEmail, IsIn, IsNotEmpty, IsOptional, IsString, Matches } from 'class-validator';

export class SignInDto {
  @IsEmail()
  @IsNotEmpty()
  email: string;
}

export class SignUpDto {
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @IsString()
  @IsNotEmpty()
  firstName: string;

  /** Optional so people with a single name can sign up */
  @IsString()
  @IsOptional()
  lastName?: string;

  @IsString()
  @IsOptional()
  referralCode?: string;
}

export class VerifyOtpDto {
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @Matches(/^\d{6}$/, { message: 'Enter the 6-digit code.' })
  otp: string;
}

export class ProviderAuthDto {
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @IsString()
  @IsOptional()
  firstName?: string;

  @IsString()
  @IsOptional()
  lastName?: string;

  @IsIn(['google', 'github'])
  @IsOptional()
  provider?: string;
}
