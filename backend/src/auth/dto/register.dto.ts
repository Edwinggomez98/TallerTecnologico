import { IsString, IsNotEmpty, MinLength, Matches, IsEmail, MaxLength } from 'class-validator';

/**
 * H-5: el campo `rol` fue ELIMINADO del DTO a propósito.
 * Con el ValidationPipe global (forbidNonWhitelisted: true) el backend
 * responde 400 si alguien intenta mandar `rol` en el body.
 * El service crea siempre CAJERO; el rol solo lo cambia un admin
 * vía PATCH /users/:id.
 */
export class RegisterDto {
  /**
   * El campo se llama `username` por compatibilidad con el frontend, pero su
   * valor es el correo electrónico: Supabase Auth identifica a los usuarios
   * por email y el trigger handle_new_user lo copia a public.usuarios.username.
   */
  @IsString()
  @IsNotEmpty({ message: 'El correo electrónico es requerido' })
  @IsEmail({}, { message: 'El correo electrónico no es válido' })
  @MaxLength(255)
  username: string;

  @IsString()
  @IsNotEmpty({ message: 'El nombre completo es requerido' })
  @MaxLength(100, { message: 'El nombre completo no puede superar 100 caracteres' })
  nombreCompleto: string;

  @IsString()
  @IsNotEmpty({ message: 'La contraseña es requerida' })
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  @Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, {
    message: 'La contraseña debe contener al menos una letra y un número',
  })
  password: string;
}
