<?php
/**
 * The Elementor widget: the block's options in Elementor's Content and
 * Style tabs, drawn by the same embed function. Loaded only when
 * Elementor is active.
 *
 * @package Haikuform
 */

defined( 'ABSPATH' ) || exit;

/**
 * Registers the widget.
 */
class Haikuform_Elementor {

	/**
	 * Hooks.
	 */
	public static function init() {
		add_action( 'elementor/widgets/register', array( __CLASS__, 'register' ) );
	}

	/**
	 * Registers the widget with Elementor.
	 *
	 * @param \Elementor\Widgets_Manager $manager Elementor's widgets.
	 */
	public static function register( $manager ) {
		require_once HAIKUFORM_DIR . 'includes/class-elementor-widget.php';
		$manager->register( new Haikuform_Elementor_Widget() );
	}
}
