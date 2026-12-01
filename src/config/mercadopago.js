const { MercadoPagoConfig, Preference, Payment } = require('mercadopago');

const cliente = new MercadoPagoConfig({
  accessToken: process.env.MP_ACCESS_TOKEN,
  options: { timeout: 10000 },
});

const preferencias = new Preference(cliente);
const pagos = new Payment(cliente);

module.exports = { preferencias, pagos };