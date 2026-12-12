-- Stock crítico (EFT): código, marca y modelo del catálogo entregado (Excel Forma B),
-- stock real y un stock mínimo por producto. Se puede correr más de una vez.
ALTER TABLE productos ADD COLUMN IF NOT EXISTS codigo VARCHAR(10);
ALTER TABLE productos ADD COLUMN IF NOT EXISTS marca VARCHAR(60);
ALTER TABLE productos ADD COLUMN IF NOT EXISTS modelo VARCHAR(60);
ALTER TABLE productos ADD COLUMN IF NOT EXISTS stock_minimo INTEGER NOT NULL DEFAULT 3;
ALTER TABLE productos DROP CONSTRAINT IF EXISTS productos_stock_minimo_check;
ALTER TABLE productos ADD CONSTRAINT productos_stock_minimo_check CHECK (stock_minimo >= 0);
CREATE UNIQUE INDEX IF NOT EXISTS productos_codigo_unico ON productos (codigo);

-- Datos del Excel: se asocian por nombre. El stock se carga solo la primera vez
-- (cuando el producto aún no tiene código), para no pisar ventas posteriores.
UPDATE productos p
SET stock = CASE WHEN p.codigo IS NULL THEN e.stock ELSE p.stock END,
    codigo = e.codigo, marca = e.marca, modelo = e.modelo
FROM (VALUES
  ('Guitarra Acústica Folk', 'GA001', 'Yamaha', 'F310', 8),
  ('Guitarra Acústica Dreadnought', 'GA002', 'Fender', 'CD-60S', 5),
  ('Guitarra Acústica Clásica 4/4', 'GA003', 'Yamaha', 'C40', 10),
  ('Guitarra Electroacústica', 'GA004', 'Takamine', 'GN20CE', 3),
  ('Guitarra 3/4 Niños', 'GA005', 'Yamaha', 'JR1', 6),
  ('Guitarra Eléctrica Stratocaster', 'GE001', 'Squier', 'Affinity Strat', 5),
  ('Guitarra Eléctrica Les Paul', 'GE002', 'Epiphone', 'Les Paul Std', 4),
  ('Guitarra Eléctrica SG', 'GE003', 'Epiphone', 'SG Standard', 3),
  ('Guitarra Eléctrica Telecaster', 'GE004', 'Squier', 'Affinity Tele', 4),
  ('Guitarra Eléctrica Semi-hollow', 'GE005', 'Epiphone', 'ES-335', 2),
  ('Bajo Eléctrico 4 Cuerdas', 'BA001', 'Squier', 'Affinity PJ', 5),
  ('Bajo Eléctrico Jazz Bass', 'BA002', 'Fender', 'Player Jazz', 2),
  ('Bajo Acústico 4 Cuerdas', 'BA003', 'Yamaha', 'APX700II', 2),
  ('Batería Acústica 5 piezas', 'BT001', 'Pearl', 'Roadshow', 2),
  ('Batería Electrónica 8 pads', 'BT002', 'Roland', 'TD-02KV', 2),
  ('Caja Snare 14', 'BT003', 'Pearl', 'STE1450', 4),
  ('Platillo Hi-Hat 14', 'BT004', 'Zildjian', 'A Series', 3),
  ('Platillo Crash 16', 'BT005', 'Zildjian', 'A Series', 3),
  ('Teclado Digital 61 teclas', 'TC001', 'Yamaha', 'PSR-E373', 4),
  ('Piano Digital 88 teclas', 'TC002', 'Yamaha', 'P-45', 2),
  ('Sintetizador 49 teclas', 'TC003', 'Arturia', 'MiniLab MKII', 5),
  ('Teclado MIDI 88 teclas', 'TC004', 'M-Audio', 'Hammer 88', 2),
  ('Amplificador Guitarra 15W', 'AM001', 'Fender', 'Frontman 15G', 5),
  ('Amplificador Guitarra 40W', 'AM002', 'Marshall', 'MG40GFX', 3),
  ('Amplificador Bajo 100W', 'AM003', 'Hartke', 'HD100', 2),
  ('Amplificador Acústico 40W', 'AM004', 'Fishman', 'Loudbox Mini', 2),
  ('Micrófono Dinámico Cardioide', 'MI001', 'Shure', 'SM58', 8),
  ('Micrófono Dinámico Instrumento', 'MI002', 'Shure', 'SM57', 6),
  ('Micrófono Condensador', 'MI003', 'Audio-Tech.', 'AT2020', 4),
  ('Micrófono USB de Condensador', 'MI004', 'Blue', 'Yeti', 5),
  ('Pedal Distorsión', 'PE001', 'Boss', 'DS-1', 7),
  ('Pedal Reverb', 'PE002', 'Boss', 'RV-6', 4),
  ('Pedal Multi-efectos', 'PE003', 'Boss', 'ME-80', 2),
  ('Pedal Tuner Cromático', 'PE004', 'Boss', 'TU-3', 8),
  ('Pedal Delay', 'PE005', 'MXR', 'Carbon Copy', 4),
  ('Pedal Overdrive', 'PE006', 'Ibanez', 'TS9', 6),
  ('Cuerdas Guitarra Eléctrica 09-42', 'AC001', 'Ernie Ball', 'Super Slinky', 25),
  ('Cuerdas Guitarra Acústica 12-53', 'AC002', 'Ernie Ball', 'Earthwood', 20),
  ('Cuerdas Bajo 45-105', 'AC003', 'Ernie Ball', 'Regular Slinky', 12),
  ('Púas de Guitarra x10 (0.73mm)', 'AC004', 'Fender', '351', 50),
  ('Capotraste Guitarra', 'AC005', 'Dunlop', 'Trigger', 15),
  ('Afinador de Clip', 'AC006', 'Snark', 'SN-5', 20),
  ('Cable Instrumento 3m', 'AC007', 'Monster', 'S100-I-3', 15),
  ('Cable Instrumento 6m', 'AC008', 'Monster', 'S100-I-6', 10),
  ('Soporte Guitarra de Piso', 'AC009', 'Hercules', 'GS302B', 12),
  ('Soporte Guitarra de Pared', 'AC010', 'Hercules', 'WAH-202', 10),
  ('Interfaz de Audio 2x2 USB', 'ES001', 'Focusrite', 'Scarlett Solo', 4),
  ('Auriculares de Estudio', 'ES002', 'Audio-Tech.', 'ATH-M20x', 6),
  ('Auriculares de Estudio Pro', 'ES003', 'Audio-Tech.', 'ATH-M50x', 4),
  ('Monitor de Estudio', 'ES004', 'Yamaha', 'HS5', 2),
  ('Pop Filter para Micrófono', 'ES005', 'Sennheiser', 'MZP 40', 8)
) AS e(nombre, codigo, marca, modelo, stock)
WHERE p.nombre = e.nombre;
