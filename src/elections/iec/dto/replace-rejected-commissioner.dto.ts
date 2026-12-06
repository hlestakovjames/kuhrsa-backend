import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class ReplaceRejectedCommissionerDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  memberNumber!: string;
}
