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
  NotFoundException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ConfigService } from '@nestjs/config';
import { Response, Request as ExpressRequest } from 'express';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { DemoLoginDto } from './dto/demo-login.dto';
import { RegisterDto } from './dto/register.dto';
import { JwtAuthGuard } from './jwt-auth.guard';
import { Public } from './jwt-auth.guard';
import { REFRESH_TOKEN_COOKIE } from './cookie.constants';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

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

  /**
   * Login rápido de demostración: usa las cuentas fijas configuradas en el
   * backend (AUTH_ADMIN_* / AUTH_VENDEDOR_*) sin exponer contraseñas en el
   * frontend. Deshabilitado por defecto; solo responde si
   * DEMO_LOGIN_ENABLED=true.
   */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('demo-login')
  async demoLogin(
    @Body() dto: DemoLoginDto,
    @Res({ passthrough: true }) res: Response,
    @Req() req: ExpressRequest,
  ) {
    if (this.configService.get<string>('DEMO_LOGIN_ENABLED') !== 'true') {
      throw new NotFoundException('Acceso rápido de demostración deshabilitado');
    }
    const ip = req.ip ?? 'unknown';
    return this.authService.demoLogin(dto, res, ip);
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

  /**
   * El cambio de contraseña está deshabilitado: las dos cuentas fijas se
   * sincronizan al arrancar desde AUTH_ADMIN_* / AUTH_VENDEDOR_* del servidor.
   */
  @UseGuards(JwtAuthGuard)
  @Post('change-password')
  async changePassword(): Promise<never> {
    throw new ForbiddenException(
      'El cambio de contraseña está deshabilitado. Las credenciales se gestionan en las variables de entorno del servidor.',
    );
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
