-- Razorpay orders for Host Pro. An order becomes paid only after its payment signature is verified.
CREATE TABLE IF NOT EXISTS payments (
  order_id text PRIMARY KEY CHECK (char_length(order_id) <= 80),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount integer NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'paid')),
  payment_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);
CREATE INDEX IF NOT EXISTS payments_user_idx ON payments (user_id);
