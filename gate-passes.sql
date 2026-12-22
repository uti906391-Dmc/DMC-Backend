CREATE TABLE IF NOT EXISTS gate_passes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  reference VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  office_id BIGINT NOT NULL,
  created_by BIGINT NOT NULL,
  issued_on DATE NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  details JSON NOT NULL,
  request_hash CHAR(64) CHARACTER SET ascii NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_gate_pass_reference (reference),
  KEY ix_gate_pass_office (office_id, id),
  CONSTRAINT fk_gate_pass_office FOREIGN KEY (office_id) REFERENCES offices(id),
  CONSTRAINT fk_gate_pass_user FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
