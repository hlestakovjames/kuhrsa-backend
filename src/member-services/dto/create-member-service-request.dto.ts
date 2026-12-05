import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateMemberServiceRequestDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  serviceCode!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(4)
  @MaxLength(160)
  subject!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(10)
  @MaxLength(5000)
  description!: string;
}
