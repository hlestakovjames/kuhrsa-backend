import { IsString, MaxLength } from 'class-validator';

export class QrCheckInDto {
  @IsString()
  @MaxLength(2000)
  token: string;
}
