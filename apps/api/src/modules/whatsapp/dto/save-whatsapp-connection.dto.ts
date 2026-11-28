import { IsBoolean, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class SaveWhatsappConnectionDto {
  @IsString() @IsNotEmpty() @MaxLength(100) name!: string;
  @IsString() @Matches(/^\d{1,40}$/) phoneNumberId!: string;
  @IsString() @IsNotEmpty() @MaxLength(40) displayPhone!: string;
  @IsString() @Matches(/^\d{1,40}$/) businessAccountId!: string;
  @IsString() @Matches(/^v\d{1,3}\.\d{1,2}$/) graphApiVersion!: string;
  @IsBoolean() isActive!: boolean;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(4096) accessToken?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(512) appSecret?: string;
  @IsOptional() @IsString() @MinLength(16) @MaxLength(256) verifyToken?: string;
}
