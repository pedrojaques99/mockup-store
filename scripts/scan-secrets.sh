#!/bin/bash
# scan-secrets.sh — barra credencial viva em arquivo rastreado (e, com --history,
# no histórico inteiro).
#
# Existe porque o README ficou meses em HEAD com a connection string de PRODUÇÃO
# do Atlas, a chave do Resend e o client secret do Google em texto puro
# (achado em 2026-08-06). Nenhum detector do repo via, porque nenhum procurava.
#
# Uso:
#   bash scripts/scan-secrets.sh              # só o que está rastreado agora
#   bash scripts/scan-secrets.sh --history    # varre todos os commits (lento)
#
# Sai 1 se achar. Feito para rodar no CI e no pre-commit.

set -uo pipefail

# Padrões de credencial que valem bloqueio. Placeholder (<...>, SEU_, xxx) passa.
PADRAO='(mongodb(\+srv)?|postgres(ql)?|mysql|redis)://[^:@/[:space:]]+:[^@[:space:]<]+@|re_[A-Za-z0-9_]{20,}|GOCSPX-[A-Za-z0-9_-]{15,}|sk_live_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{32,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{30,}|xox[baprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY'

# Placeholder óbvio: não é vazamento.
FALSO='<[^>]*>|SEU_|SUA_|YOUR_|EXAMPLE|EXEMPLO|PLACEHOLDER|xxxx|test_webhook|localhost'

ACHOU=0

echo "=== segredo em arquivo rastreado ==="
HITS=$(git ls-files -z \
  | xargs -0 grep -nIE "$PADRAO" 2>/dev/null \
  | grep -vE "$FALSO" \
  | grep -vE '^\.env\.example:' \
  | grep -vE '^src/__tests__/' \
  || true)
if [ -n "$HITS" ]; then
  # mascara o valor: mostra onde, nunca o segredo
  echo "$HITS" | sed -E 's#(://)[^:@]+:[^@]+(@)#\1***:***\2#g; s#(re_|GOCSPX-|sk_live_|sk-|ghp_|AIza)[A-Za-z0-9_-]+#\1***#g'
  ACHOU=1
else
  echo "  nenhum."
fi
echo ""

if [ "${1:-}" = "--history" ]; then
  echo "=== segredo no histórico (todos os commits) ==="
  H=$(git log -p --all 2>/dev/null \
    | grep -E "^\+.*($PADRAO)" \
    | grep -vE "$FALSO" \
    || true)
  if [ -n "$H" ]; then
    echo "$H" | sed -E 's#(://)[^:@]+:[^@]+(@)#\1***:***\2#g; s#(re_|GOCSPX-|sk_live_|sk-|ghp_|AIza)[A-Za-z0-9_-]+#\1***#g' | head -40
    echo ""
    echo "  !! Histórico sujo. Limpar HEAD não basta: quem clonar continua vendo."
    echo "  !! Rotacione a credencial PRIMEIRO. Reescrever histórico não desvaza."
    ACHOU=1
  else
    echo "  nenhum."
  fi
  echo ""
fi

if [ $ACHOU -eq 0 ]; then
  echo "OK — nenhuma credencial viva encontrada."
  exit 0
fi
echo "FALHOU — credencial encontrada. Rotacione antes de qualquer coisa."
exit 1
