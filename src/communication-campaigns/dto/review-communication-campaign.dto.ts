import { IsString, Length } from 'class-validator';

export class ReviewCommunicationCampaignDto {
  @IsString()
  @Length(5, 1000)
  note!: string;
}
