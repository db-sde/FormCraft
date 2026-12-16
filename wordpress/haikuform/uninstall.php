<?php
/**
 * Removes everything the plugin saved: its options and transients.
 *
 * @package Haikuform
 */

defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

$haikuform_options = array(
	'haikuform_api_key',
	'haikuform_workspace',
	'haikuform_defaults',
	'haikuform_form_hosts',
	'haikuform_forms_fetched',
	'haikuform_notice_dismissed',
	'haikuform_exit',
);
foreach ( $haikuform_options as $haikuform_option ) {
	delete_option( $haikuform_option );
}
delete_transient( 'haikuform_forms' );

// Anything else named haikuform_ (messages kept for a minute per user).
global $wpdb;
// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- uninstall clean-up.
$wpdb->query(
	$wpdb->prepare(
		"DELETE FROM {$wpdb->options} WHERE option_name LIKE %s OR option_name LIKE %s OR option_name LIKE %s",
		$wpdb->esc_like( 'haikuform_' ) . '%',
		$wpdb->esc_like( '_transient_haikuform_' ) . '%',
		$wpdb->esc_like( '_transient_timeout_haikuform_' ) . '%'
	)
);
