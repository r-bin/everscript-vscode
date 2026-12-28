/*
 * $8F:C905 entity_animation_sprite_direction_and_offset_init, RTL, 16-bit A, 16-bit X and Y.
 * Initializes entity directional animation offsets and frame strides from facing angle words.
 *
 * Low confidence — Initializes entity directional animation offsets and frame strides from facing angle words.
 *
 * The asm points the direct page at $2100 and multiplies with the Mode 7 unit: two writes to M7A and one to M7B, then
 * MPYM is the product's middle byte and up. These are I/O, so they go through soe_io_*: a direct page access reaches
 * only memory on the recomp's host and stopped the game (2026-12-28).
 */
#include "soe.h"
#include "soe_ram.h"

#define M7A  0x211Bu   /* 16-bit multiplicand, low byte first ($1B with D = $2100) */
#define M7B  0x211Cu   /* 8-bit multiplier */
#define MPYM 0x2135u   /* bits 8-23 of the signed product */

SOE_BIND(entity_animation_sprite_direction_and_offset_init, 0x8FC905, RTL)
{
    SOE_AT(0xC905);
    DP16(r, 0x42u) = ABSI16(r, 0x0002u, r->x);
    soe_carry(r, false);
    r->a = soe_adc16(r, r->x, 4u);
    r->d = 0x2100u;
    r->y = r->a;
    r->a = 0x2100u;
    soe_nz16(r, 0x2100u);
    for (;;) {
        SOE_AT_LOOP(0xC914, r);
        r->a = 0u;
        r->p |= SOE_M;
        soe_set_a8(r, ABSI8(r, 0x0004u, r->y));
        if (SOE_A8(r) >= 3u) {
            SOE_AT(0xC930);
            soe_set_a8(r, (uint8_t)(SOE_A8(r) - 1u));
            ABSI8(r, 0x0004u, r->y) = SOE_A8(r);
            soe_set_a8(r, (uint8_t)(SOE_A8(r) << 1));
            r->x = r->a;
            SOE_LOAD(0xC935, r->x);
            soe_io_write8(M7A, ROM8(0x8FCB18u + r->x));
            soe_io_write8(M7A, ROM8(0x8FCB19u + r->x));
            soe_io_write8(M7B, (uint8_t)(ABSI8(r, 0x000Cu, r->y) - ABSI8(r, 0x0007u, r->y)));
            r->x = soe_io_read16(MPYM);
            ABS16(r, 0x0016u) = r->x;
            soe_set_a8(r, (uint8_t)(ABSI8(r, 0x0004u, r->y) << 1));
            r->x = r->a;
            SOE_LOAD(0xC954, r->x);
            soe_io_write8(M7A, ROM8(0x8FCA50u + r->x));
            soe_io_write8(M7A, ROM8(0x8FCA51u + r->x));
            soe_io_write8(M7B, ABSI8(r, 0x000Au, r->y));
            soe_set_a8(r, ABSI8(r, 0x000Au, r->y));
            r->p &= (uint8_t)~SOE_M;
            r->a = (uint16_t)(soe_io_read16(MPYM) + ABS16(r, 0x0016u));
            ABSI16(r, 0x0006u, r->y) = (uint16_t)(r->a + ABSI16(r, 0x0006u, r->y));
            r->x = r->a;
            r->a = ((uint16_t)((r->a >> 3) + 1u) >> 1) & 0x00FFu;
            r->p |= SOE_M;
            ABSI8(r, 0x000Au, r->y) = SOE_A8(r);
        } else {
            SOE_AT(0xC920);
            ABSI8(r, 0x0007u, r->y) = ABSI8(r, 0x000Cu, r->y);
            ABSI8(r, 0x0006u, r->y) = 0u;
            ABSI8(r, 0x000Au, r->y) = 0u;
        }
        SOE_AT(0xC983);
        soe_set_a8(r, ABSI8(r, 0x0005u, r->y));
        if (SOE_A8(r) >= 3u) {
            SOE_AT(0xC99A);
            soe_set_a8(r, (uint8_t)(SOE_A8(r) - 1u));
            ABSI8(r, 0x0005u, r->y) = SOE_A8(r);
            soe_set_a8(r, (uint8_t)(SOE_A8(r) << 1));
            r->x = r->a;
            SOE_LOAD(0xC99F, r->x);
            soe_io_write8(M7A, ROM8(0x8FCB18u + r->x));
            soe_io_write8(M7A, ROM8(0x8FCB19u + r->x));
            soe_io_write8(M7B, (uint8_t)(ABSI8(r, 0x000Du, r->y) - ABSI8(r, 0x0009u, r->y)));
            r->x = soe_io_read16(MPYM);
            ABS16(r, 0x0016u) = r->x;
            soe_set_a8(r, (uint8_t)(ABSI8(r, 0x0005u, r->y) << 1));
            r->x = r->a;
            SOE_LOAD(0xC9BE, r->x);
            soe_io_write8(M7A, ROM8(0x8FCA50u + r->x));
            soe_io_write8(M7A, ROM8(0x8FCA51u + r->x));
            soe_io_write8(M7B, ABSI8(r, 0x000Bu, r->y));
            soe_set_a8(r, ABSI8(r, 0x000Bu, r->y));
            r->p &= (uint8_t)~SOE_M;
            r->a = (uint16_t)(soe_io_read16(MPYM) + ABS16(r, 0x0016u));
            ABSI16(r, 0x0008u, r->y) = (uint16_t)(r->a + ABSI16(r, 0x0008u, r->y));
            r->p |= SOE_M;
            ABSI8(r, 0x000Bu, r->y) = (uint8_t)(((uint16_t)((r->a >> 3) + 1u) >> 1) & 0x00FFu);
            r->x = r->a;
        } else {
            SOE_AT(0xC98A);
            ABSI8(r, 0x0009u, r->y) = ABSI8(r, 0x000Du, r->y);
            ABSI8(r, 0x0008u, r->y) = 0u;
            ABSI8(r, 0x000Bu, r->y) = 0u;
        }
        SOE_AT(0xC9ED);
        r->p &= (uint8_t)~SOE_M;
        soe_carry(r, false);
        r->a = soe_adc16(r, r->y, 0x000Eu);
        ABS16(r, 0x0042u)--;
        r->y = r->a;
        soe_nz16(r, ABS16(r, 0x0042u));
        if (ABS16(r, 0x0042u) == 0) {
            SOE_AT(0xC9FD);
            r->d = 0u;
            r->a = 0u;
            soe_nz16(r, 0u);
            return;
        }
        SOE_AT(0xC9FA);
    }
}
