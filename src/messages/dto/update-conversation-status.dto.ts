import { IsEnum } from 'class-validator';
import { ConversationStatus } from '../../../generated/prisma/client';

export class UpdateConversationStatusDto {
  @IsEnum(ConversationStatus)
  status!: ConversationStatus;
}
