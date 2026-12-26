import { IsString, IsNotEmpty, MinLength, Matches } from "class-validator";

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty({ message: "La contraseña actual es requerida" })
  currentPassword: string;

  @IsString()
  @IsNotEmpty({ message: "La nueva contraseña es requerida" })
  @MinLength(8, {
    message: "La nueva contraseña debe tener al menos 8 caracteres",
  })
  @Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, {
    message: "La nueva contraseña debe contener al menos una letra y un número",
  })
  newPassword: string;

  @IsString()
  @IsNotEmpty({ message: "La confirmación de contraseña es requerida" })
  confirmPassword: string;
}
