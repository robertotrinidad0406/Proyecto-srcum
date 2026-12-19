import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
} from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator.js';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AuthService } from './auth.service.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';

@ApiTags('Autenticación')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register')
  @ApiOperation({ summary: 'Crear una cuenta de empleado' })
  @ApiCreatedResponse({ description: 'La cuenta se creó correctamente.' })
  @ApiBadRequestResponse({
    description: 'Los datos enviados no son válidos o están incompletos.',
  })
  @ApiConflictResponse({
    description: 'El correo electrónico ya está registrado.',
  })
  register(@Body() input: RegisterDto) {
    return this.authService.register(input);
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Iniciar sesión y obtener un token JWT' })
  @ApiOkResponse({ description: 'Token de acceso JWT.' })
  @ApiBadRequestResponse({
    description: 'Las credenciales tienen un formato inválido.',
  })
  @ApiUnauthorizedResponse({ description: 'Credenciales incorrectas.' })
  login(@Body() input: LoginDto) {
    return this.authService.login(input);
  }

  @Get('profile')
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: '[AUTENTICADO] Obtener el perfil del usuario autenticado',
  
   })
  @ApiOkResponse({ description: 'Perfil obtenido correctamente.' })
  @ApiUnauthorizedResponse({
    description: 'Token inválido o no proporcionado.',
  })
  profile(
    @Req()
    request: {
      user: {
        id: string;
        name: string;
        ecorreo: string;
        role: string;
      };
    },
  ) {
    return request.user;
  }
}
