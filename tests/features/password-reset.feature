Feature: Reset a forgotten password through a mail
  As a person who forgot the password
  I want the portal to send me a link by mail
  So that I can set a new password and sign in again

  Scenario: Reset the password with the link of the mail
    Given I am on the sign-in portal
    When I ask to reset the password of "recovery"
    Then the portal should say "An email has been sent to your address"
    And a mail "Reset your password" should come to "recovery"
    When I open the reset link of the mail to "recovery"
    And I set the new password of "recovery"
    Then the password should be reset
    And a mail "Password changed successfully" should come to "recovery"
    When I sign in as "recovery"
    Then I should be signed in as "recovery"

  Scenario: A link of the mail resets the password once only
    Given I am on the sign-in portal
    When I ask to reset the password of "recovery"
    And I open the reset link of the mail to "recovery"
    And I set the new password of "recovery"
    Then the password should be reset
    When I open the same reset link again
    Then the portal should say "the verification token might have expired"

  Scenario: The new password must meet the password policy
    Given I am on the sign-in portal
    When I ask to reset the password of "recovery"
    And I open the reset link of the mail to "recovery"
    And I set the new password "short1A!" repeated as "short1A!"
    Then the new password should be refused with "does not meet the password policy requirements"

  Scenario: The two fields of the new password must match
    Given I am on the sign-in portal
    When I ask to reset the password of "recovery"
    And I open the reset link of the mail to "recovery"
    And I set the new password "Long.Password1" repeated as "Long.Password2"
    Then the new password should be refused with "Passwords do not match"
