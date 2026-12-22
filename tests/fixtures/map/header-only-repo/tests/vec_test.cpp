#include <gtest/gtest.h>
#include <tiny/vec.hpp>

TEST(Vec, Norm) { EXPECT_GT(tiny::Vec3{}.norm(), -tiny::EPS); }
