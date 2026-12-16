<?php
/**
 * [haikuform form="…" type="popup" button_text="Book a call" trigger="delay" delay="8"]
 * [haikuform form="…" type="popup" trigger="exit" exit_mobile="scroll-up" cap="7d"]
 *
 * @package Haikuform
 */

defined( 'ABSPATH' ) || exit;

/**
 * The shortcode, for classic editors and page builders.
 */
class Haikuform_Shortcode {

	/**
	 * Hooks.
	 */
	public static function init() {
		add_shortcode( 'haikuform', array( __CLASS__, 'render' ) );
	}

	/**
	 * Draws the form. Unknown attributes are ignored.
	 *
	 * @param array|string $atts The shortcode's attributes.
	 * @return string HTML.
	 */
	public static function render( $atts ) {
		$defaults = haikuform_defaults();
		$atts     = shortcode_atts(
			array(
				'form'         => '',
				'type'         => $defaults['type'],
				'height'       => 'auto',
				'button_text'  => $defaults['button_text'],
				'button_color' => '',
				'trigger'      => 'click',
				'delay'        => 5,
				'scroll'       => 50,
				'exit_mobile'  => '',
				'exit_time'    => '',
				'cap'          => '',
				'min_time'     => '',
				'min_scroll'   => '',
				'pages'        => '',
				'exclude'      => '',
				'consent'      => '',
				'theme'        => '',
				'page_details' => $defaults['page_details'] ? 'yes' : 'no',
				'user_details' => $defaults['user_details'] ? 'yes' : 'no',
			),
			is_array( $atts ) ? $atts : array(),
			'haikuform'
		);
		return haikuform_render_embed(
			array(
				'form'         => $atts['form'],
				'type'         => $atts['type'],
				'height'       => $atts['height'],
				'button_text'  => $atts['button_text'],
				'button_color' => $atts['button_color'],
				'trigger'      => $atts['trigger'],
				'delay'        => (int) $atts['delay'],
				'scroll'       => (int) $atts['scroll'],
				'exit_mobile'  => $atts['exit_mobile'],
				'exit_time'    => $atts['exit_time'],
				'cap'          => $atts['cap'],
				'min_time'     => $atts['min_time'],
				'min_scroll'   => $atts['min_scroll'],
				'pages'        => $atts['pages'],
				'exclude'      => $atts['exclude'],
				'consent'      => $atts['consent'],
				'theme'        => $atts['theme'],
				'page_details' => self::yes( $atts['page_details'] ),
				'user_details' => self::yes( $atts['user_details'] ),
			)
		);
	}

	/**
	 * "yes", "true", "1" and "on" are yes.
	 *
	 * @param mixed $value An attribute.
	 * @return bool
	 */
	private static function yes( $value ) {
		return in_array( strtolower( (string) $value ), array( 'yes', 'true', '1', 'on' ), true );
	}
}
