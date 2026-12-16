<?php
/**
 * Plugin Name:       Haikuform
 * Plugin URI:        https://haikuform.com/wordpress
 * Description:       Put Haikuform forms on your pages: a block, a shortcode and an Elementor widget, in every embed style.
 * Version:           1.1.0
 * Requires at least: 6.3
 * Requires PHP:      7.4
 * Author:            Haikuform
 * Author URI:        https://haikuform.com
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       haikuform
 * Domain Path:       /languages
 *
 * @package Haikuform
 */

defined( 'ABSPATH' ) || exit;

define( 'HAIKUFORM_VERSION', '1.1.0' );
define( 'HAIKUFORM_FILE', __FILE__ );
define( 'HAIKUFORM_DIR', plugin_dir_path( __FILE__ ) );
define( 'HAIKUFORM_URL', plugin_dir_url( __FILE__ ) );

/*
 * Haikuform's own address: form ids without a host, the forms list and
 * oEmbed use it. A site can point the plugin elsewhere (a staging copy)
 * by defining HAIKUFORM_APP_URL in wp-config.php.
 */
if ( ! defined( 'HAIKUFORM_APP_URL' ) ) {
	define( 'HAIKUFORM_APP_URL', 'https://form-craft-ivory.vercel.app' );
}

require_once HAIKUFORM_DIR . 'includes/functions.php';
require_once HAIKUFORM_DIR . 'includes/class-api.php';
require_once HAIKUFORM_DIR . 'includes/class-settings.php';
require_once HAIKUFORM_DIR . 'includes/class-shortcode.php';
require_once HAIKUFORM_DIR . 'includes/class-oembed.php';
require_once HAIKUFORM_DIR . 'includes/class-block.php';
require_once HAIKUFORM_DIR . 'includes/class-site-popup.php';

Haikuform_Settings::init();
Haikuform_Shortcode::init();
Haikuform_Oembed::init();
Haikuform_Block::init();
Haikuform_Site_Popup::init();

/**
 * The Elementor widget, only when Elementor is active.
 */
function haikuform_load_elementor() {
	if ( did_action( 'elementor/loaded' ) ) {
		require_once HAIKUFORM_DIR . 'includes/class-elementor.php';
		Haikuform_Elementor::init();
	}
}
add_action( 'plugins_loaded', 'haikuform_load_elementor' );

/**
 * A "Settings" link on the Plugins screen.
 *
 * @param string[] $links The plugin's action links.
 * @return string[]
 */
function haikuform_action_links( $links ) {
	$url = admin_url( 'options-general.php?page=haikuform' );
	array_unshift( $links, '<a href="' . esc_url( $url ) . '">' . esc_html__( 'Settings', 'haikuform' ) . '</a>' );
	return $links;
}
add_filter( 'plugin_action_links_' . plugin_basename( __FILE__ ), 'haikuform_action_links' );
