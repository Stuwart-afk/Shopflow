import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
  ParseIntPipe,
} from '@nestjs/common';
import {
  IsArray,
  ArrayMaxSize,
  ArrayNotEmpty,
  IsBoolean,
  IsInt,
  IsString,
  Length,
  Min,
} from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { Role } from '../auth/enums/role.enum.js';
import { ChatService, type Actor } from './chat.service.js';
class Message {
  @IsString() @Length(1, 2000) body!: string;
  @IsString() @Length(8, 100) clientId!: string;
}
class Receipt {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(100)
  @IsInt({ each: true })
  @Min(1, { each: true })
  ids!: number[];
}
class Claim {
  @IsBoolean() take!: boolean;
}
@Controller('chat')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.SERVICE_ADVISOR, Role.CUSTOMER, Role.MECHANIC)
export class ChatController {
  constructor(private chat: ChatService) {}
  @Get() list(@Req() r: { user: Actor }) {
    return this.chat.list(r.user);
  }
  @Get(':id/:thread') messages(
    @Req() r: { user: Actor },
    @Param('id') id: string,
    @Param('thread') t: string,
    @Query('before', new ParseIntPipe({ optional: true })) before?: number,
  ) {
    return this.chat.messages(r.user, id, t, before);
  }
  @Post(':id/:thread') send(
    @Req() r: { user: Actor },
    @Param('id') id: string,
    @Param('thread') t: string,
    @Body() dto: Message,
  ) {
    return this.chat.send(r.user, id, t, dto.body, dto.clientId);
  }
  @Post(':id/:thread/read') read(
    @Req() r: { user: Actor },
    @Param('id') id: string,
    @Param('thread') t: string,
    @Body() dto: Receipt,
  ) {
    return this.chat.read(r.user, id, t, dto.ids);
  }
  @Post(':id/:thread/claim')
  @Roles(Role.SERVICE_ADVISOR)
  claim(
    @Req() r: { user: Actor },
    @Param('id') id: string,
    @Param('thread') t: string,
    @Body() dto: Claim,
  ) {
    return this.chat.claim(r.user, id, t, dto.take);
  }
}
