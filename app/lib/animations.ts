import { degreesToRadians } from "@/lib/utils";
import { TABLE_HEIGHT } from "@/lib/constants";

export const getShoePosition = () => ({
  shoePositionX: 5.5,
  shoePositionY: TABLE_HEIGHT,
  shoePositionZ: -4.5,
  shoeRotationY: degreesToRadians(10),
  shoeRotationZ: degreesToRadians(180),
});

export const getHandPositionBySeat = (seat: number) => {
  switch (seat) {
    case 1:
      return { x: 4, z: 0 };
    case 2:
      return { x: 2, z: 0.5 };
    case 3:
      return { x: 0, z: 1 };
    case 4:
      return { x: -2, z: 0.5 };
    case 5:
      return { x: -4, z: 0 };
    default:
      return { x: 0, z: 0 };
  }
};
