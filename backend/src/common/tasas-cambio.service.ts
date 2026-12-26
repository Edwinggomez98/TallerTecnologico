import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Moneda } from '../entities/enums';

export type TasasPorUSD = Record<Moneda, number>;

const TASAS_POR_DEFECTO: TasasPorUSD = {
  [Moneda.USD]: 1,
  [Moneda.USDT]: 1,
  [Moneda.COP]: 3100,
  [Moneda.BS]: 950,
};

const CLAVES_ENV: Record<Moneda, string[]> = {
  [Moneda.USD]: ['CAJA_TASA_USD'],
  [Moneda.USDT]: ['CAJA_TASA_USDT'],
  [Moneda.COP]: ['CAJA_TASA_COP'],
  [Moneda.BS]: ['CAJA_TASA_BS', 'CAJA_TASA_Bs'],
};

@Injectable()
export class TasasCambioService {
  constructor(private readonly configService: ConfigService) {}

  getTasa(moneda: Moneda): number {
    for (const clave of CLAVES_ENV[moneda]) {
      const valor = this.configService.get<string>(clave);
      if (valor === undefined || valor.trim() === '') continue;

      const tasa = Number(valor);
      if (!Number.isFinite(tasa) || tasa <= 0) {
        throw new InternalServerErrorException(
          `La variable ${clave} debe contener una tasa numérica mayor que cero`,
        );
      }
      return tasa;
    }

    return TASAS_POR_DEFECTO[moneda];
  }

  getTasas(): TasasPorUSD {
    return {
      [Moneda.USD]: this.getTasa(Moneda.USD),
      [Moneda.USDT]: this.getTasa(Moneda.USDT),
      [Moneda.COP]: this.getTasa(Moneda.COP),
      [Moneda.BS]: this.getTasa(Moneda.BS),
    };
  }

  toUSD(moneda: Moneda, monto: number): number {
    return Number(monto) / this.getTasa(moneda);
  }

  fromUSD(moneda: Moneda, montoUSD: number): number {
    return Number(montoUSD) * this.getTasa(moneda);
  }
}
