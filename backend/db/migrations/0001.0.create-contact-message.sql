-- Messages reçus par le formulaire de contact (fonctionnalité d'exemple Contact/SendMessage).
CREATE TABLE contact_message (
    id uuid PRIMARY KEY,
    name text NOT NULL,
    email text NOT NULL,
    subject text NOT NULL,
    message text NOT NULL,
    received_at timestamp with time zone NOT NULL
);
