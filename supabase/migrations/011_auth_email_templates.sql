-- Add auth sign-up email template trigger types and seed defaults

ALTER TABLE email_templates
  DROP CONSTRAINT IF EXISTS email_templates_trigger_type_check;

ALTER TABLE email_templates
  ADD CONSTRAINT email_templates_trigger_type_check CHECK (
    trigger_type IN (
      'signup_confirmation',
      'cohost_joined',
      'cohost_cancelled',
      'event_created_announcement',
      'signup_email_verification',
      'signup_approved',
      'signup_rejected'
    )
  );

ALTER TABLE event_email_templates
  DROP CONSTRAINT IF EXISTS event_email_templates_trigger_type_check;

ALTER TABLE event_email_templates
  ADD CONSTRAINT event_email_templates_trigger_type_check CHECK (
    trigger_type IN (
      'signup_confirmation',
      'cohost_joined',
      'cohost_cancelled',
      'event_created_announcement',
      'signup_email_verification',
      'signup_approved',
      'signup_rejected'
    )
  );

INSERT INTO email_templates (template_name, trigger_type, subject_template, body_template, is_default, is_active)
VALUES (
  'Default Sign-Up Email Verification',
  'signup_email_verification',
  'Verify Your Email — Miqaat Management Portal',
  E'Baad Salaam il jameel,\n\nThank you for registering for the Miqaat Management Portal. Please verify your email address by clicking the link below before signing in:\n\n{{verification_link}}\n\nIf you did not request this account, you can safely ignore this email.',
  TRUE,
  TRUE
)
ON CONFLICT DO NOTHING;

INSERT INTO email_templates (template_name, trigger_type, subject_template, body_template, is_default, is_active)
VALUES (
  'Default Account Approved Notification',
  'signup_approved',
  'Account Approved — Miqaat Management Portal (ITS: {{its_number}})',
  E'Baad Salaam il jameel {{member_name}},\n\nYour sign-up request for the Miqaat Management Portal (ITS: {{its_number}}) has been approved by the Super Admin.\n\nYou can now sign in with your email and password at:\n{{login_url}}',
  TRUE,
  TRUE
)
ON CONFLICT DO NOTHING;

INSERT INTO email_templates (template_name, trigger_type, subject_template, body_template, is_default, is_active)
VALUES (
  'Default Sign-Up Rejected Notification',
  'signup_rejected',
  'Sign-Up Request Update — Miqaat Management Portal',
  E'Baad Salaam il jameel,\n\nWe were unable to approve your sign-up request for the Miqaat Management Portal (ITS: {{its_number}}).\n\nIf you believe this is an error, please contact an Admin for assistance.',
  TRUE,
  TRUE
)
ON CONFLICT DO NOTHING;
