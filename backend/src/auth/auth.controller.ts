import {
  Controller,
  Post,
  Get,
  Body,
  UseGuards,
  Request,
  Req,
  Res,
  ForbiddenException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Response, Request as ExpressRequest } from 'express';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { RegisterDto } from './dto/register.dto';
import { JwtAuthGuard } from './jwt-auth.guard';
import { Public } from './jwt-auth.guard';
import { REFRESH_TOKEN_COOKIE } from './cookie.constants';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } }) // 5 attempts per minute
  @Post('login')
  async login(
    @Body() loginDto: LoginDto,
    @Res({ passthrough: true }) res: Response,
    @Req() req: ExpressRequest,
  ) {
    const ip = req.ip ?? 'unknown';
    return this.authService.login(loginDto, res, ip);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } }) // la rotación refresca con cada llamada
  @Post('refresh')
  async refresh(@Req() req: ExpressRequest, @Res({ passthrough: true }) res: Response) {
    const refreshToken: string | undefined = req.cookies?.[REFRESH_TOKEN_COOKIE];
    return this.authService.refreshToken(refreshToken, res);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('logout')
  async logout(@Req() req: ExpressRequest, @Res({ passthrough: true }) res: Response) {
    return this.authService.logout(req, res);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  async getCurrentUser(@Request() req: any) {
    return this.authService.getCurrentUser(req.user.userId);
  }

  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } }) // M-2: evitar fuerza bruta de cambio de password
  @Post('change-password')
  async changePassword(@Body() dto: ChangePasswordDto, @Request() req: any) {
    return this.authService.changePassword(req.user.userId, dto);
  }

  /**
   * El registro público está deshabilitado: el sistema solo admite dos
   * cuentas fijas (admin y vendedor) definidas en variables de entorno y
   * sincronizadas al arrancar en Better Auth (UsuariosFijosService).
   */
  @UseGuards(JwtAuthGuard)
  @Post('register')
  async register(@Body() _registerDto: RegisterDto): Promise<never> {
    throw new ForbiddenException(
      'El registro de usuarios está deshabilitado. Solo existen las cuentas de administrador y vendedor configuradas en el sistema.',
    );
  }
}
