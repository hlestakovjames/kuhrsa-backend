import { IsISO8601, IsOptional, IsString, MaxLength } from 'class-validator';

export class AssignUserRoleDto {
  @IsOptional()
  @IsISO8601()
  startsAt?: string;

  @IsOptional()
  @IsISO8601()
  endsAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  authorityReference?: string;
}
