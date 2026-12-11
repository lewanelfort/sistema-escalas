// Telefone brasileiro: máscara, exibição e link do WhatsApp.
//
// O backend é a fonte da verdade da validação e guarda em E.164
// (+5596999999999). Aqui só formatamos para a tela e montamos o link
// wa.me — nunca gerando link para número que não parece válido.

const VALID_DDD_RANGES: [number, number][] = [
  [11, 19],
  [21, 22],
  [24, 24],
  [27, 28],
  [31, 35],
  [37, 38],
  [41, 49],
  [51, 51],
  [53, 55],
  [61, 69],
  [71, 71],
  [73, 75],
  [77, 77],
  [79, 79],
  [81, 89],
  [91, 99],
];

function isValidDdd(ddd: number): boolean {
  return VALID_DDD_RANGES.some(([start, end]) => ddd >= start && ddd <= end);
}

/** Dígitos nacionais (DDD + número) ou null se não parecer telefone BR válido. */
export function nationalDigits(phone: string | null | undefined): string | null {
  if (!phone) return null;
  if (/[a-zA-Z]/.test(phone)) return null;
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('0055')) digits = digits.slice(2);
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) {
    digits = digits.slice(2);
  }
  if (digits.length !== 10 && digits.length !== 11) return null;
  if (!isValidDdd(Number(digits.slice(0, 2)))) return null;
  const number = digits.slice(2);
  if (number.length === 9 && !number.startsWith('9')) return null;
  if (number.length === 8 && !'2345'.includes(number[0])) return null;
  return digits;
}

/** Exibição (96) 99999-9999 / (96) 3333-3333; legado inválido volta como está. */
export function formatPhone(phone: string | null | undefined): string {
  if (!phone) return '—';
  const digits = nationalDigits(phone);
  if (!digits) return phone;
  const ddd = digits.slice(0, 2);
  const number = digits.slice(2);
  const split = number.length === 9 ? 5 : 4;
  return `(${ddd}) ${number.slice(0, split)}-${number.slice(split)}`;
}

/** Máscara leve enquanto digita: (96) 99999-9999. */
export function maskPhoneInput(value: string): string {
  let digits = value.replace(/\D/g, '');
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) {
    digits = digits.slice(2);
  }
  digits = digits.slice(0, 11);
  if (digits.length === 0) return '';
  if (digits.length <= 2) return `(${digits}`;
  const ddd = digits.slice(0, 2);
  const number = digits.slice(2);
  const split = number.length > 8 ? 5 : 4;
  if (number.length <= split) return `(${ddd}) ${number}`;
  return `(${ddd}) ${number.slice(0, split)}-${number.slice(split)}`;
}

/** Link wa.me com mensagem pronta, ou null sem telefone válido. */
export function whatsappLink(phone: string | null | undefined, message: string): string | null {
  const digits = nationalDigits(phone);
  if (!digits) return null;
  return `https://wa.me/55${digits}?text=${encodeURIComponent(message)}`;
}

const WEEKDAYS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

export function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? fullName;
}

/** Mensagem de aviso de escala, curta e calorosa. */
export function scheduleWhatsAppMessage(params: {
  volunteerName: string;
  ministryName: string;
  serviceTitle: string;
  serviceDate: string; // YYYY-MM-DD
  startTime: string; // HH:MM:SS
  roleName: string;
  scheduleUrl: string;
}): string {
  const [y, m, d] = params.serviceDate.split('-').map(Number);
  const weekday = WEEKDAYS[new Date(y, m - 1, d).getDay()];
  const date = `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
  const time = params.startTime.slice(0, 5);
  return (
    `Oi, ${firstName(params.volunteerName)}! Você está escalado(a) no ${params.ministryName} ` +
    `no ${params.serviceTitle}, ${weekday} ${date} às ${time}, função ${params.roleName}. ` +
    `Veja a escala completa aqui: ${params.scheduleUrl} — qualquer imprevisto, me avisa. Deus abençoe!`
  );
}

/** Mensagem simples de contato para a aba Equipa. */
export function contactWhatsAppMessage(volunteerName: string, ministryName: string): string {
  return `Oi, ${firstName(volunteerName)}! Aqui é da presidência do ${ministryName}. Podemos conversar sobre a escala?`;
}
